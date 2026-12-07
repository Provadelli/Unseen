// Provedor gratuito: dados abertos do OpenStreetMap, sem chave e sem cadastro.
// Comércios: Overpass API (https://wiki.openstreetmap.org/wiki/Overpass_API).
// Busca de endereço: Photon (https://photon.komoot.io), geocodificador sobre o OSM.
// Os dois serviços públicos pedem uso moderado: uma consulta por busca, sem varreduras.

// Servidores públicos, tentados em ordem. Eles lotam com frequência; por isso há reservas.
// Lista de instâncias: https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances
export const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const BUSY_MESSAGE = 'Os servidores públicos do OpenStreetMap estão ocupados agora. Espere um minuto e tente de novo.';
export const PHOTON_ENDPOINT = 'https://photon.komoot.io/api/';
export const DEFAULT_USER_AGENT = 'open-source-business-finder/1.0';

// Caixa que cobre o Brasil: o autocomplete só sugere lugares daqui.
const BRAZIL_BBOX = '-74.0,-34.0,-34.7,5.3';
const MAX_ELEMENTS = 1500;

export class OsmError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'OsmError';
    this.status = status;
  }
}

const re = (s) => new RegExp(`^(${s})$`);
const isBarber = (t) => t.shop === 'barber' || (t.shop === 'hairdresser' && /barber/.test(t.hairdresser ?? ''));

/**
 * Tags do OSM para cada categoria do Unseen. `q` são os filtros do Overpass;
 * `match` decide a categoria de um elemento. A ordem vai do mais específico ao mais geral,
 * para uma padaria que também é restaurante contar como padaria.
 */
export const OSM_RULES = [
  { type: 'barber_shop', q: ['["shop"="barber"]', '["shop"="hairdresser"]["hairdresser"~"barber"]'], match: isBarber },
  { type: 'beauty_salon', q: ['["shop"~"^(beauty|hairdresser|nails|cosmetics)$"]'], match: (t) => re('beauty|hairdresser|nails|cosmetics').test(t.shop) && !isBarber(t) },
  { type: 'bakery', q: ['["shop"~"^(bakery|pastry)$"]'], match: (t) => re('bakery|pastry').test(t.shop) },
  { type: 'cafe', q: ['["amenity"="cafe"]'], match: (t) => t.amenity === 'cafe' },
  { type: 'bar', q: ['["amenity"~"^(bar|pub|biergarten)$"]'], match: (t) => re('bar|pub|biergarten').test(t.amenity) },
  { type: 'restaurant', q: ['["amenity"~"^(restaurant|fast_food|food_court|ice_cream)$"]'], match: (t) => re('restaurant|fast_food|food_court|ice_cream').test(t.amenity) },
  { type: 'dentist', q: ['["amenity"="dentist"]', '["healthcare"="dentist"]'], match: (t) => t.amenity === 'dentist' || t.healthcare === 'dentist' },
  { type: 'veterinary_care', q: ['["amenity"="veterinary"]'], match: (t) => t.amenity === 'veterinary' },
  { type: 'pet_store', q: ['["shop"~"^(pet|pet_grooming)$"]'], match: (t) => re('pet|pet_grooming').test(t.shop) },
  { type: 'gym', q: ['["leisure"="fitness_centre"]'], match: (t) => t.leisure === 'fitness_centre' },
  { type: 'car_wash', q: ['["amenity"="car_wash"]'], match: (t) => t.amenity === 'car_wash' },
  { type: 'car_repair', q: ['["shop"~"^(car_repair|tyres)$"]'], match: (t) => re('car_repair|tyres').test(t.shop) },
  { type: 'clothing_store', q: ['["shop"~"^(clothes|shoes|boutique)$"]'], match: (t) => re('clothes|shoes|boutique').test(t.shop) },
  { type: 'florist', q: ['["shop"~"^(florist|garden_centre)$"]'], match: (t) => re('florist|garden_centre').test(t.shop) },
  { type: 'hardware_store', q: ['["shop"~"^(hardware|doityourself|trade|paint)$"]'], match: (t) => re('hardware|doityourself|trade|paint').test(t.shop) },
  { type: 'furniture_store', q: ['["shop"~"^(furniture|interior_decoration)$"]'], match: (t) => re('furniture|interior_decoration').test(t.shop) },
  { type: 'real_estate_agency', q: ['["office"="estate_agent"]'], match: (t) => t.office === 'estate_agent' },
  { type: 'accounting', q: ['["office"~"^(accountant|tax_advisor)$"]'], match: (t) => re('accountant|tax_advisor').test(t.office) },
  { type: 'laundry', q: ['["shop"~"^(laundry|dry_cleaning)$"]'], match: (t) => re('laundry|dry_cleaning').test(t.shop) },
  { type: 'electrician', q: ['["craft"="electrician"]'], match: (t) => t.craft === 'electrician' },
  { type: 'plumber', q: ['["craft"="plumber"]'], match: (t) => t.craft === 'plumber' },
  { type: 'locksmith', q: ['["shop"="locksmith"]', '["craft"="locksmith"]'], match: (t) => t.shop === 'locksmith' || t.craft === 'locksmith' },
];

const RULES = new Map(OSM_RULES.map((r) => [r.type, r]));

/** Monta a consulta do Overpass: só comércios com nome, dentro do raio, nos tipos escolhidos. */
export function buildOverpassQuery({ lat, lng, radius, types }) {
  const around = `(around:${Math.round(radius)},${lat.toFixed(6)},${lng.toFixed(6)})`;
  const lines = types.flatMap((type) => RULES.get(type)?.q ?? []).map((f) => `  nwr${f}["name"]${around};`);
  return `[out:json][timeout:25];\n(\n${lines.join('\n')}\n);\nout center tags ${MAX_ELEMENTS};`;
}

/** Primeiro link encontrado: site próprio, depois redes sociais (que contam como presença fraca). */
function websiteFrom(t) {
  const site = t.website ?? t['contact:website'] ?? t.url;
  if (site) return withScheme(site.split(';')[0].trim());
  const social = [
    ['contact:instagram', 'instagram.com'],
    ['instagram', 'instagram.com'],
    ['contact:facebook', 'facebook.com'],
    ['facebook', 'facebook.com'],
    ['contact:tiktok', 'tiktok.com'],
  ];
  for (const [key, host] of social) {
    const v = t[key]?.split(';')[0].trim();
    if (!v) continue;
    if (/^https?:\/\//i.test(v) || v.includes('.')) return withScheme(v);
    return `https://${host}/${v.replace(/^@/, '')}`;
  }
  return undefined;
}

function withScheme(v) {
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

/** Telefone do OSM em formato livre: devolve o texto para exibir e o número com +55 quando der. */
export function phoneFrom(t) {
  const raw = [t.phone, t['contact:phone'], t['contact:mobile'], t.mobile, t['contact:whatsapp']]
    .find((v) => typeof v === 'string' && v.trim());
  if (!raw) return { display: undefined, international: undefined };
  const display = raw.split(/[;,]/)[0].trim();
  let digits = display.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  const international = digits.startsWith('55') && (digits.length === 12 || digits.length === 13) ? `+${digits}` : undefined;
  return { display, international };
}

function addressFrom(t) {
  const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(', ');
  const area = t['addr:suburb'] ?? t['addr:neighbourhood'] ?? t['addr:city'];
  return [street, area].filter(Boolean).join(' · ');
}

/**
 * Converte um elemento do Overpass no formato de lugar da Places API,
 * para reaproveitar a mesma normalização e classificação.
 * Redes (marcas com `brand` ou `brand:wikidata`) são descartadas: o site é da marca, não da loja.
 */
export function osmToPlace(el, types) {
  const t = el.tags ?? {};
  if (!t.name || t.brand || t['brand:wikidata']) return null;
  const rule = OSM_RULES.find((r) => types.includes(r.type) && r.match(t));
  if (!rule) return null;
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const phone = phoneFrom(t);
  const address = addressFrom(t);
  const mapsQuery = address ? `${t.name}, ${address.replace(' · ', ', ')}` : `${t.name} ${lat.toFixed(5)},${lng.toFixed(5)}`;
  return {
    id: `osm_${el.type[0]}${el.id}`,
    displayName: { text: t.name },
    formattedAddress: address,
    location: { latitude: lat, longitude: lng },
    primaryType: rule.type,
    websiteUri: websiteFrom(t),
    nationalPhoneNumber: phone.display,
    internationalPhoneNumber: phone.international,
    // Busca pública do Google Maps (sem API): ajuda a conferir se o comércio já tem site.
    googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`,
    osmUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    businessStatus: 'OPERATIONAL',
  };
}

/** Junta o tempo limite com o cancelamento de quem chamou (nova busca, por exemplo). */
function withTimeout(signal, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  return AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal;
}

async function postOverpass(endpoint, query, { fetchImpl, userAgent, timeoutMs, signal }) {
  // No navegador não mandamos User-Agent: o navegador já envia o dele, e um cabeçalho
  // extra obrigaria uma consulta prévia de CORS. Os demais cabeçalhos são "simples".
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' };
  if (userAgent) headers['User-Agent'] = userAgent;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: new URLSearchParams({ data: query }).toString(),
    signal: withTimeout(signal, timeoutMs),
  });
  if (res.status === 429 || res.status >= 500) throw new OsmError(429, BUSY_MESSAGE);
  if (!res.ok) throw new OsmError(502, `Erro ${res.status} no OpenStreetMap.`);
  // Alguns erros chegam com status 200 e uma página XHTML em vez de JSON.
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new OsmError(/timed out|out of memory/i.test(text) ? 504 : 429, BUSY_MESSAGE);
  }
  if (data.remark && /runtime error|timed out|out of memory/i.test(data.remark)) {
    throw new OsmError(504, 'A consulta ao OpenStreetMap demorou demais. Diminua a distância ou os tipos.');
  }
  return data.elements ?? [];
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Busca os comércios de todos os tipos numa única consulta.
 * Roda no navegador (padrão do app: cada visitante usa a cota do próprio IP) e no servidor.
 * Os servidores públicos recusam quando estão cheios e pedem nova tentativa com espera:
 * passamos por todos e, se nenhum aceitar, esperamos e repetimos até o prazo.
 */
export async function osmSearch(query, {
  fetchImpl = fetch,
  endpoints = OVERPASS_ENDPOINTS,
  userAgent = DEFAULT_USER_AGENT,
  retryDelays = [2000, 3000, 4000, 5000],
  deadlineMs = 55000,
  signal,
} = {}) {
  const ql = buildOverpassQuery(query);
  const start = Date.now();
  let lastError = new OsmError(429, BUSY_MESSAGE);
  for (let round = 0; round <= retryDelays.length; round++) {
    if (round > 0) await sleep(retryDelays[round - 1]);
    for (const endpoint of endpoints) {
      signal?.throwIfAborted();
      const remaining = deadlineMs - (Date.now() - start);
      if (remaining < 3000) throw lastError;
      try {
        const elements = await postOverpass(endpoint, ql, { fetchImpl, userAgent, signal, timeoutMs: Math.min(30000, remaining) });
        return {
          places: elements.map((el) => osmToPlace(el, query.types)).filter(Boolean),
          saturated: elements.length >= MAX_ELEMENTS,
        };
      } catch (error) {
        if (signal?.aborted) throw error;
        lastError = error.name === 'OsmError' ? error : new OsmError(429, BUSY_MESSAGE);
      }
    }
  }
  throw lastError;
}

/** Sugestões de endereço pelo Photon, já com coordenadas (não precisa de segunda chamada). */
export async function osmAutocomplete({ input, fetchImpl = fetch, userAgent = DEFAULT_USER_AGENT }) {
  const params = new URLSearchParams({ q: input, limit: '6', bbox: BRAZIL_BBOX });
  let res;
  try {
    res = await fetchImpl(`${PHOTON_ENDPOINT}?${params}`, {
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new OsmError(502, 'A busca de endereços está fora do ar. Use sua localização ou tente de novo.');
  }
  if (!res.ok) throw new OsmError(res.status === 429 ? 429 : 502, 'A busca de endereços está ocupada. Tente de novo em instantes.');
  const data = await res.json();
  const seen = new Set();
  const out = [];
  for (const f of data.features ?? []) {
    const p = f.properties ?? {};
    const [lng, lat] = f.geometry?.coordinates ?? [];
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const main = p.name ?? [p.street, p.housenumber].filter(Boolean).join(', ');
    if (!main) continue;
    const secondary = [p.district, p.city, p.state].filter((v, i, a) => v && v !== main && a.indexOf(v) === i).join(', ');
    const key = `${main}|${secondary}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: `osm_${p.osm_type ?? 'X'}${p.osm_id ?? out.length}`, main, secondary, lat, lng });
  }
  return out;
}

// ---------- Reserva: Nominatim ----------
// Quando nenhum servidor do Overpass responde, buscamos no Nominatim, o buscador oficial do OSM.
// Política: no máximo 1 pedido por segundo e até 40 resultados por pedido.
// https://operations.osmfoundation.org/policies/nominatim/

export const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_LIMIT = 40;

/** Tags pesquisadas no Nominatim para cada tipo (uma consulta por tag). */
export const NOMINATIM_TAGS = {
  barber_shop: ['shop=barber', 'shop=hairdresser'],
  beauty_salon: ['shop=beauty', 'shop=hairdresser', 'shop=nails'],
  bakery: ['shop=bakery', 'shop=pastry'],
  cafe: ['amenity=cafe'],
  bar: ['amenity=bar', 'amenity=pub'],
  restaurant: ['amenity=restaurant', 'amenity=fast_food'],
  dentist: ['amenity=dentist'],
  veterinary_care: ['amenity=veterinary'],
  pet_store: ['shop=pet'],
  gym: ['leisure=fitness_centre'],
  car_wash: ['amenity=car_wash'],
  car_repair: ['shop=car_repair', 'shop=tyres'],
  clothing_store: ['shop=clothes', 'shop=shoes', 'shop=boutique'],
  florist: ['shop=florist'],
  hardware_store: ['shop=hardware', 'shop=doityourself'],
  furniture_store: ['shop=furniture'],
  real_estate_agency: ['office=estate_agent'],
  accounting: ['office=accountant'],
  laundry: ['shop=laundry', 'shop=dry_cleaning'],
  electrician: ['craft=electrician'],
  plumber: ['craft=plumber'],
  locksmith: ['shop=locksmith', 'craft=locksmith'],
};

/** Converte um resultado do Nominatim (com extratags e endereço) no formato de elemento do Overpass. */
export function nominatimToElement(x) {
  const a = x.address ?? {};
  const tags = {
    ...(x.extratags ?? {}),
    name: x.name || undefined,
    [x.category]: x.type,
    'addr:street': a.road,
    'addr:housenumber': a.house_number,
    'addr:suburb': a.suburb ?? a.neighbourhood,
    'addr:city': a.city ?? a.town ?? a.village,
  };
  for (const k of Object.keys(tags)) if (tags[k] === undefined) delete tags[k];
  return { type: x.osm_type, id: x.osm_id, lat: Number(x.lat), lon: Number(x.lon), tags };
}

/** Caixa (oeste, norte, leste, sul) que envolve o círculo da busca. */
export function viewbox({ lat, lng, radius }) {
  const dLat = radius / 111320;
  const dLng = radius / (111320 * Math.cos((lat * Math.PI) / 180));
  return [lng - dLng, lat + dLat, lng + dLng, lat - dLat].map((v) => v.toFixed(6)).join(',');
}

export async function nominatimSearch(query, { fetchImpl = fetch, signal, userAgent = DEFAULT_USER_AGENT, delayMs = 1100 } = {}) {
  const tags = [...new Set(query.types.flatMap((t) => NOMINATIM_TAGS[t] ?? []))];
  const box = viewbox(query);
  const byId = new Map();
  let saturated = 0;
  let failed = 0;
  for (const [i, tag] of tags.entries()) {
    if (i > 0) await sleep(delayMs);
    signal?.throwIfAborted();
    const params = new URLSearchParams({
      q: `[${tag}]`, viewbox: box, bounded: '1', format: 'jsonv2',
      extratags: '1', addressdetails: '1', limit: String(NOMINATIM_LIMIT), 'accept-language': 'pt-BR',
    });
    try {
      const headers = { Accept: 'application/json' };
      if (userAgent) headers['User-Agent'] = userAgent;
      const res = await fetchImpl(`${NOMINATIM_ENDPOINT}?${params}`, { headers, signal: withTimeout(signal, 15000) });
      if (!res.ok) throw new OsmError(res.status === 429 ? 429 : 502, BUSY_MESSAGE);
      const list = await res.json();
      if (list.length >= NOMINATIM_LIMIT) saturated++;
      for (const x of list) byId.set(`${x.osm_type}${x.osm_id}`, nominatimToElement(x));
    } catch (error) {
      if (signal?.aborted) throw error;
      failed++;
    }
  }
  if (failed === tags.length) throw new OsmError(429, BUSY_MESSAGE);
  const elements = [...byId.values()];
  return {
    places: elements.map((el) => osmToPlace(el, query.types)).filter(Boolean),
    saturated: saturated > 0,
    failed,
  };
}

/**
 * Busca do navegador: tenta o Overpass por pouco tempo e, se nenhum servidor
 * responder, usa o Nominatim. Devolve também um aviso para a tela.
 */
export async function osmSearchWithFallback(query, { signal, fetchImpl = fetch, userAgent = null, overpass = {}, nominatim = {} } = {}) {
  try {
    const r = await osmSearch(query, { signal, fetchImpl, userAgent, retryDelays: [2000], deadlineMs: 25000, ...overpass });
    return { ...r, source: 'overpass', warnings: [] };
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  const r = await nominatimSearch(query, { signal, fetchImpl, userAgent, ...nominatim });
  const warnings = ['Os servidores principais do OpenStreetMap estão ocupados; usamos o servidor reserva (Nominatim), que traz até 40 comércios por tipo.'];
  if (r.failed) warnings.push(`${r.failed} das consultas ao servidor reserva falharam; tente de novo para ver mais.`);
  return { places: r.places, saturated: r.saturated, source: 'nominatim', warnings };
}
