// Provedor Geoapify: os mesmos dados do OpenStreetMap, servidos por uma empresa,
// sem fila e sem depender dos servidores públicos voluntários.
// Plano grátis: 3.000 créditos por dia, sem cartão. Sem cartão não há cobrança:
// quando a cota do dia acaba, a API recusa e o app volta para os servidores públicos do OSM.
// Docs: https://apidocs.geoapify.com/docs/places/
import { osmToPlace } from '../public/core/osm.js';

export const PLACES_ENDPOINT = 'https://api.geoapify.com/v2/places';
export const GEOAPIFY_LIMIT = 200;

/**
 * Categorias da Geoapify para cada tipo do Unseen, e a tag do OSM equivalente,
 * usada quando os dados brutos do OSM não vêm na resposta.
 */
export const GEOAPIFY_CATEGORIES = {
  barber_shop: { cats: ['service.beauty.hairdresser'], tag: ['shop', 'barber'] },
  beauty_salon: { cats: ['service.beauty'], tag: ['shop', 'beauty'] },
  bakery: { cats: ['commercial.food_and_drink.bakery'], tag: ['shop', 'bakery'] },
  cafe: { cats: ['catering.cafe'], tag: ['amenity', 'cafe'] },
  bar: { cats: ['catering.bar', 'catering.pub'], tag: ['amenity', 'bar'] },
  restaurant: { cats: ['catering.restaurant', 'catering.fast_food'], tag: ['amenity', 'restaurant'] },
  dentist: { cats: ['healthcare.dentist'], tag: ['amenity', 'dentist'] },
  veterinary_care: { cats: ['pet.veterinary'], tag: ['amenity', 'veterinary'] },
  pet_store: { cats: ['pet.shop'], tag: ['shop', 'pet'] },
  gym: { cats: ['sport.fitness'], tag: ['leisure', 'fitness_centre'] },
  car_wash: { cats: ['service.vehicle.car_wash'], tag: ['amenity', 'car_wash'] },
  car_repair: { cats: ['service.vehicle.repair'], tag: ['shop', 'car_repair'] },
  clothing_store: { cats: ['commercial.clothing'], tag: ['shop', 'clothes'] },
  florist: { cats: ['commercial.florist'], tag: ['shop', 'florist'] },
  hardware_store: { cats: ['commercial.houseware_and_hardware'], tag: ['shop', 'hardware'] },
  furniture_store: { cats: ['commercial.furniture_and_interior'], tag: ['shop', 'furniture'] },
  real_estate_agency: { cats: ['office.estate_agent', 'service.estate_agent'], tag: ['office', 'estate_agent'] },
  accounting: { cats: ['office.accountant'], tag: ['office', 'accountant'] },
  laundry: { cats: ['service.cleaning.laundry', 'service.cleaning.dry_cleaning'], tag: ['shop', 'laundry'] },
  electrician: { cats: ['service.electrician'], tag: ['craft', 'electrician'] },
  // A Geoapify não tem categoria de encanador: o tipo fica sem resultados neste provedor.
  plumber: { cats: [], tag: ['craft', 'plumber'] },
  locksmith: { cats: ['service.locksmith'], tag: ['shop', 'locksmith'] },
};

export class GeoapifyError extends Error {
  constructor(status, message, code) {
    super(message);
    this.name = 'GeoapifyError';
    this.status = status;
    this.code = code;
  }
}

const OSM_TYPES = { n: 'node', w: 'way', r: 'relation', node: 'node', way: 'way', relation: 'relation' };

/** Converte um lugar da Geoapify no formato de lugar usado pelo Unseen. */
export function geoapifyToPlace(feature, types) {
  const p = feature.properties ?? {};
  const raw = p.datasource?.raw ?? {};
  const [lng, lat] = feature.geometry?.coordinates ?? [p.lon, p.lat];
  const tags = {
    ...raw,
    name: raw.name ?? p.name,
    website: raw.website ?? p.website,
    phone: raw.phone ?? p.contact?.phone,
    brand: raw.brand ?? p.brand,
    'addr:street': raw['addr:street'] ?? p.street,
    'addr:housenumber': raw['addr:housenumber'] ?? p.housenumber,
    'addr:suburb': raw['addr:suburb'] ?? p.suburb ?? p.district,
    'addr:city': raw['addr:city'] ?? p.city,
  };
  for (const k of Object.keys(tags)) if (tags[k] === undefined || tags[k] === null) delete tags[k];
  const el = {
    type: OSM_TYPES[raw.osm_type] ?? 'node',
    id: raw.osm_id ?? String(p.place_id ?? '').slice(0, 40),
    lat,
    lon: lng,
    tags,
  };
  const direct = osmToPlace(el, types);
  if (direct) return direct;

  // Sem as tags brutas, decide o tipo pelas categorias da Geoapify.
  const cats = p.categories ?? [];
  const type = types.find((t) => GEOAPIFY_CATEGORIES[t]?.cats.some((c) => cats.some((x) => x === c || x.startsWith(`${c}.`))));
  if (!type) return null;
  const [k, v] = GEOAPIFY_CATEGORIES[type].tag;
  return osmToPlace({ ...el, tags: { ...tags, [k]: v } }, [type]);
}

function friendly(status) {
  if (status === 401 || status === 403) return { message: 'A chave da Geoapify foi recusada. Confira a GEOAPIFY_API_KEY no Vercel.', code: 'key' };
  if (status === 402 || status === 429) return { message: 'Os créditos grátis de hoje da Geoapify acabaram.', code: 'quota' };
  return { message: `Erro ${status} na Geoapify.`, code: 'upstream' };
}

/** Uma única chamada traz todos os tipos escolhidos dentro do raio. */
export async function geoapifySearch(query, { apiKey, fetchImpl = fetch, limit = GEOAPIFY_LIMIT }) {
  const cats = [...new Set(query.types.flatMap((t) => GEOAPIFY_CATEGORIES[t]?.cats ?? []))];
  if (!cats.length) return { places: [], saturated: false };
  const params = new URLSearchParams({
    categories: cats.join(','),
    filter: `circle:${query.lng.toFixed(6)},${query.lat.toFixed(6)},${Math.round(query.radius)}`,
    bias: `proximity:${query.lng.toFixed(6)},${query.lat.toFixed(6)}`,
    limit: String(limit),
    lang: 'pt',
    apiKey,
  });
  let res;
  try {
    res = await fetchImpl(`${PLACES_ENDPOINT}?${params}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  } catch {
    throw new GeoapifyError(502, 'Não foi possível falar com a Geoapify.', 'upstream');
  }
  if (!res.ok) {
    const { message, code } = friendly(res.status);
    throw new GeoapifyError(code === 'quota' ? 429 : 502, message, code);
  }
  const data = await res.json();
  const features = data.features ?? [];
  return {
    places: features.map((f) => geoapifyToPlace(f, query.types)).filter(Boolean),
    saturated: features.length >= limit,
    warnings: query.types.includes('plumber') ? ['A Geoapify não tem a categoria Encanadores: esse tipo fica sem resultados.'] : [],
  };
}
