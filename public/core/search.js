import { CATEGORY_LABELS } from './categories.js';
import { classifyWebsite } from './classify.js';
import { buildGrid, distanceMeters } from './geo.js';
import { whatsappLink } from './phone.js';

const STATUS_ORDER = { sem_site: 0, presenca_fraca: 1, com_site: 2 };

/** Converte um lugar da Places API no formato usado pela interface. */
export function normalizePlace(place, origin, fallbackType) {
  const lat = place.location?.latitude;
  const lng = place.location?.longitude;
  const { status, host } = classifyWebsite(place.websiteUri);
  const type = place.primaryType ?? fallbackType;
  return {
    id: place.id,
    name: place.displayName?.text ?? 'Sem nome',
    address: place.formattedAddress ?? '',
    lat,
    lng,
    distance: Number.isFinite(lat) && Number.isFinite(lng) ? Math.round(distanceMeters(origin, { lat, lng })) : null,
    type,
    typeLabel: place.primaryTypeDisplayName?.text ?? CATEGORY_LABELS.get(type) ?? type,
    website: place.websiteUri ?? null,
    websiteHost: host,
    status,
    phone: place.nationalPhoneNumber ?? null,
    whatsapp: whatsappLink(place.internationalPhoneNumber),
    mapsUrl: place.googleMapsUri ?? null,
    osmUrl: place.osmUrl ?? null,
    rating: place.rating ?? null,
    ratingCount: place.userRatingCount ?? 0,
    businessStatus: place.businessStatus ?? 'OPERATIONAL',
  };
}

/** Executa tarefas assíncronas com no máximo `limit` em paralelo. */
async function runPool(tasks, limit) {
  const results = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const i = next++;
      try {
        results[i] = { ok: true, value: await tasks[i]() };
      } catch (error) {
        results[i] = { ok: false, error };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

/**
 * Faz a busca completa: grade de pontos x categorias, remove duplicados,
 * descarta o que está fora do raio ou fechado e ordena (sem site primeiro).
 * @param {object} query  saída de parseSearch
 * @param {(args: { center: object, type: string }) => Promise<object[]>} fetchPlaces
 */
export async function searchBusinesses(query, fetchPlaces, { concurrency = 4 } = {}) {
  const grid = buildGrid(query);
  const jobs = grid.flatMap((center) => query.types.map((type) => ({ center, type })));
  const outcomes = await runPool(
    jobs.map((job) => () => fetchPlaces(job)),
    concurrency,
  );

  const failures = outcomes.filter((o) => !o.ok);
  if (failures.length === outcomes.length) throw failures[0].error;

  const lists = outcomes.map((o, i) => (o.ok ? { places: o.value, type: jobs[i].type } : null)).filter(Boolean);
  const saturated = lists.filter((l) => l.places.length >= 20).length;
  return finalize(query, lists, {
    requests: jobs.length,
    failedRequests: failures.length,
    saturatedRequests: saturated,
    warnings: failures.length ? [failures[0].error.message] : [],
  });
}

/**
 * Busca gratuita no OpenStreetMap: uma única consulta cobre todos os tipos,
 * então a "cobertura" (grade de pontos) não se aplica.
 * @param {(query: object) => Promise<{ places: object[], saturated: boolean }>} fetchOsm
 */
export async function searchBusinessesOsm(query, fetchOsm) {
  const { places, saturated, source = 'overpass', warnings = [] } = await fetchOsm(query);
  const result = finalize(query, [{ places, type: query.types[0] }], {
    requests: 1,
    failedRequests: 0,
    saturatedRequests: saturated ? 1 : 0,
    warnings,
  });
  return { ...result, source };
}

/** Remove duplicados, descarta o que está fora do raio ou fechado e ordena (sem site primeiro). */
function finalize(query, lists, { warnings, ...stats }) {
  const origin = { lat: query.lat, lng: query.lng };
  const byId = new Map();
  for (const { places, type } of lists) {
    for (const raw of places) {
      if (!raw?.id || byId.has(raw.id)) continue;
      const place = normalizePlace(raw, origin, type);
      if (place.distance === null || place.distance > query.radius) continue;
      if (place.businessStatus === 'CLOSED_PERMANENTLY') continue;
      byId.set(place.id, place);
    }
  }

  const results = [...byId.values()].sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.distance - b.distance,
  );
  const counts = { sem_site: 0, presenca_fraca: 0, com_site: 0 };
  for (const r of results) counts[r.status]++;

  return {
    results,
    stats: { ...stats, total: results.length, counts },
    warnings,
  };
}
