import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CATEGORIES } from '../public/core/categories.js';
import {
  NOMINATIM_TAGS, OSM_RULES, buildOverpassQuery, nominatimSearch, nominatimToElement, osmAutocomplete, osmSearch,
  osmSearchWithFallback, osmToPlace, phoneFrom, viewbox,
} from '../public/core/osm.js';
import { createHandler, optionsFromEnv } from '../src/server.js';

const CENTER = { lat: -23.5617, lng: -46.6826 };
const node = (id, tags, d = 0.001) => ({ type: 'node', id, lat: CENTER.lat + d, lon: CENTER.lng, tags });

/** fetch falso: responde em ordem e guarda as chamadas. */
function fakeFetch(...responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: String(url), init });
    const r = responses[Math.min(calls.length - 1, responses.length - 1)];
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200 });
  };
  fn.calls = calls;
  return fn;
}

function fakeRes() {
  return {
    status: 0, headers: {}, body: '',
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(body) { this.body = String(body ?? ''); },
  };
}

describe('regras de tags do OpenStreetMap', () => {
  it('toda categoria do Unseen tem regra no OSM', () => {
    const covered = new Set(OSM_RULES.map((r) => r.type));
    for (const c of CATEGORIES) assert.ok(covered.has(c.type), c.type);
  });

  it('a consulta do Overpass pede só comércios com nome, no raio, nos tipos escolhidos', () => {
    const q = buildOverpassQuery({ ...CENTER, radius: 1000, types: ['bakery', 'locksmith'] });
    assert.match(q, /\[out:json\]/);
    assert.match(q, /nwr\["shop"~"\^\(bakery\|pastry\)\$"\]\["name"\]\(around:1000,-23\.561700,-46\.682600\);/);
    assert.match(q, /\["craft"="locksmith"\]/);
    assert.doesNotMatch(q, /restaurant/);
  });
});

describe('conversão de elementos do OSM', () => {
  const all = CATEGORIES.map((c) => c.type);

  it('barbearia e salão ficam separados; padaria que também é restaurante conta como padaria', () => {
    assert.equal(osmToPlace(node(1, { name: 'Barbearia X', shop: 'hairdresser', hairdresser: 'barber' }), all).primaryType, 'barber_shop');
    assert.equal(osmToPlace(node(2, { name: 'Salão Y', shop: 'hairdresser' }), all).primaryType, 'beauty_salon');
    assert.equal(osmToPlace(node(3, { name: 'Padoca', shop: 'bakery', amenity: 'restaurant' }), all).primaryType, 'bakery');
    assert.equal(osmToPlace(node(3, { name: 'Padoca', shop: 'bakery', amenity: 'restaurant' }), ['restaurant']).primaryType, 'restaurant');
  });

  it('descarta sem nome, redes de marca e tipos não pedidos', () => {
    assert.equal(osmToPlace(node(4, { shop: 'bakery' }), all), null);
    assert.equal(osmToPlace(node(5, { name: 'Rede', amenity: 'fast_food', 'brand:wikidata': 'Q38076' }), all), null);
    assert.equal(osmToPlace(node(5, { name: 'Rede 2', amenity: 'fast_food', brand: 'Rede 2' }), all), null);
    assert.equal(osmToPlace(node(6, { name: 'Chaveiro', shop: 'locksmith' }), ['bakery']), null);
  });

  it('site, rede social, endereço e links', () => {
    const site = osmToPlace(node(7, { name: 'A', shop: 'bakery', website: 'padariaa.com.br' }), all);
    assert.equal(site.websiteUri, 'https://padariaa.com.br');
    const insta = osmToPlace(node(8, { name: 'B', shop: 'bakery', 'contact:instagram': '@padariab' }), all);
    assert.equal(insta.websiteUri, 'https://instagram.com/padariab');
    const way = osmToPlace({ type: 'way', id: 9, center: { lat: CENTER.lat, lon: CENTER.lng }, tags: { name: 'C', shop: 'bakery', 'addr:street': 'Rua Um', 'addr:housenumber': '10', 'addr:suburb': 'Pinheiros' } }, all);
    assert.equal(way.id, 'osm_w9');
    assert.equal(way.formattedAddress, 'Rua Um, 10 · Pinheiros');
    assert.equal(way.osmUrl, 'https://www.openstreetmap.org/way/9');
    assert.match(way.googleMapsUri, /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=C%2C%20Rua%20Um/);
  });

  it('telefone em formato livre vira +55 quando dá', () => {
    assert.deepEqual(phoneFrom({ phone: '+55 11 91234-5678' }), { display: '+55 11 91234-5678', international: '+5511912345678' });
    assert.equal(phoneFrom({ 'contact:phone': '(11) 3456-7890; (11) 3456-7891' }).international, '+551134567890');
    assert.equal(phoneFrom({ phone: '011 91234-5678' }).international, '+5511912345678');
    assert.equal(phoneFrom({ phone: '123' }).international, undefined);
    assert.equal(phoneFrom({}).display, undefined);
  });
});

describe('osmSearch e osmAutocomplete', () => {
  const query = { ...CENTER, radius: 1000, types: ['bakery'], density: 1 };

  it('usa o servidor reserva quando o primeiro está ocupado', async () => {
    const fetchImpl = fakeFetch({ status: 429 }, { body: { elements: [node(1, { name: 'P', shop: 'bakery' })] } });
    const { places, saturated } = await osmSearch(query, { fetchImpl, endpoints: ['https://a.test', 'https://b.test'] });
    assert.equal(places.length, 1);
    assert.equal(saturated, false);
    assert.deepEqual(fetchImpl.calls.map((c) => c.url), ['https://a.test', 'https://b.test']);
    assert.match(fetchImpl.calls[0].init.body, /^data=/);
  });

  it('página de erro com status 200 também passa para o reserva', async () => {
    const xhtml = '<html><body><p><strong>Error</strong>: runtime error: open64: 2 No such file</p></body></html>';
    let n = 0;
    const fetchImpl = async () => (n++ === 0 ? new Response(xhtml, { status: 200 }) : new Response(JSON.stringify({ elements: [] })));
    const { places } = await osmSearch(query, { fetchImpl, endpoints: ['https://a.test', 'https://b.test'] });
    assert.deepEqual(places, []);
    assert.equal(n, 2);
  });

  it('se todos estão cheios, espera e tenta de novo', async () => {
    const fetchImpl = fakeFetch({ status: 502 }, { status: 504 }, { body: { elements: [node(1, { name: 'P', shop: 'bakery' })] } });
    const { places } = await osmSearch(query, { fetchImpl, endpoints: ['https://a.test', 'https://b.test'], retryDelays: [1] });
    assert.equal(places.length, 1);
    assert.equal(fetchImpl.calls.length, 3);
  });

  it('erro claro quando todos falham', async () => {
    const fetchImpl = fakeFetch({ status: 502 });
    await assert.rejects(osmSearch(query, { fetchImpl, endpoints: ['https://a.test', 'https://b.test'], retryDelays: [] }), { name: 'OsmError', status: 429, message: /ocupados/ });
    const offline = fakeFetch(new TypeError('fetch failed'));
    await assert.rejects(osmSearch(query, { fetchImpl: offline, endpoints: ['https://a.test'], retryDelays: [] }), { status: 429 });
  });

  it('no navegador vai sem User-Agent (evita CORS prévio) e respeita o cancelamento', async () => {
    const fetchImpl = fakeFetch({ body: { elements: [] } });
    await osmSearch(query, { fetchImpl, endpoints: ['https://a.test'], userAgent: null });
    assert.equal(fetchImpl.calls[0].init.headers['User-Agent'], undefined);
    assert.deepEqual(Object.keys(fetchImpl.calls[0].init.headers).sort(), ['Accept', 'Content-Type']);

    const controller = new AbortController();
    controller.abort();
    await assert.rejects(osmSearch(query, { fetchImpl, endpoints: ['https://a.test'], signal: controller.signal }), { name: 'AbortError' });
  });

  it('autocomplete do Photon devolve coordenadas e tira repetidos', async () => {
    const feature = (name, extra = {}) => ({
      geometry: { coordinates: [-46.70, -23.56] },
      properties: { osm_type: 'N', osm_id: 1, name, district: 'Pinheiros', city: 'São Paulo', state: 'São Paulo', ...extra },
    });
    const fetchImpl = fakeFetch({ body: { features: [feature('Pinheiros'), feature('Pinheiros'), feature(undefined, { street: 'Rua Dois', housenumber: '5' })] } });
    const out = await osmAutocomplete({ input: 'pinheiros', fetchImpl });
    assert.equal(out.length, 2);
    assert.deepEqual(out[0], { id: 'osm_N1', main: 'Pinheiros', secondary: 'São Paulo', lat: -23.56, lng: -46.70 });
    assert.equal(out[1].main, 'Rua Dois, 5');
    assert.match(fetchImpl.calls[0].url, /bbox=/);
  });
});

describe('reserva no Nominatim', () => {
  const query = { ...CENTER, radius: 1000, types: ['bakery', 'barber_shop'], density: 1 };
  const hit = (id, extra = {}) => ({
    osm_type: 'node', osm_id: id, lat: String(CENTER.lat), lon: String(CENTER.lng), category: 'shop', type: 'bakery',
    name: `Padaria ${id}`, address: { road: 'Rua Um', house_number: '1', suburb: 'Centro', city: 'São Paulo' }, extratags: null, ...extra,
  });

  it('todo tipo tem tags no Nominatim e a caixa envolve o raio', () => {
    for (const c of CATEGORIES) assert.ok(NOMINATIM_TAGS[c.type]?.length, c.type);
    const [w, n, e, so] = viewbox(query).split(',').map(Number);
    assert.ok(w < CENTER.lng && e > CENTER.lng && n > CENTER.lat && so < CENTER.lat);
    assert.ok(Math.abs(n - CENTER.lat - 1000 / 111320) < 1e-5);
  });

  it('converte o resultado em elemento do OSM', () => {
    const el = nominatimToElement(hit(7, { extratags: { website: 'https://x.com.br' } }));
    assert.deepEqual(el.tags, { website: 'https://x.com.br', name: 'Padaria 7', shop: 'bakery', 'addr:street': 'Rua Um', 'addr:housenumber': '1', 'addr:suburb': 'Centro', 'addr:city': 'São Paulo' });
    assert.equal(osmToPlace(el, ['bakery']).websiteUri, 'https://x.com.br');
  });

  it('uma consulta por tag, sem repetir tags nem comércios', async () => {
    const fetchImpl = fakeFetch({ body: [hit(1), hit(2)] }, { body: [hit(2)] }, { body: [hit(3, { type: 'hairdresser', extratags: { hairdresser: 'barber' } })] });
    const r = await nominatimSearch(query, { fetchImpl, delayMs: 0 });
    assert.deepEqual(fetchImpl.calls.map((c) => new URL(c.url).searchParams.get('q')), ['[shop=bakery]', '[shop=pastry]', '[shop=barber]', '[shop=hairdresser]']);
    assert.equal(new URL(fetchImpl.calls[0].url).searchParams.get('bounded'), '1');
    assert.deepEqual(r.places.map((p) => p.primaryType).sort(), ['bakery', 'bakery', 'barber_shop']);
  });

  it('Overpass fora do ar cai no Nominatim, com aviso', async () => {
    const fetchImpl = async (url) => (String(url).includes('nominatim')
      ? new Response(JSON.stringify([hit(1)]))
      : new Response('cheio', { status: 502 }));
    const r = await osmSearchWithFallback({ ...query, types: ['bakery'] }, { fetchImpl, overpass: { retryDelays: [] }, nominatim: { delayMs: 0 } });
    assert.equal(r.source, 'nominatim');
    assert.equal(r.places.length, 1);
    assert.match(r.warnings[0], /reserva/);
  });

  it('Overpass respondendo não chama o Nominatim', async () => {
    const fetchImpl = fakeFetch({ body: { elements: [node(1, { name: 'P', shop: 'bakery' })] } });
    const r = await osmSearchWithFallback(query, { fetchImpl });
    assert.equal(r.source, 'overpass');
    assert.ok(fetchImpl.calls.every((c) => !c.url.includes('nominatim')));
  });
});

describe('servidor no modo gratuito', () => {
  it('sem chave do Google o padrão é OSM; com chave, Google; MOCK=1, demonstração', () => {
    assert.equal(optionsFromEnv({}).provider, 'osm');
    assert.equal(optionsFromEnv({ GOOGLE_PLACES_API_KEY: 'k' }).provider, 'google');
    assert.equal(optionsFromEnv({ GOOGLE_PLACES_API_KEY: 'k', MOCK: '1' }).provider, 'mock');
  });

  it('config, autocomplete e busca usam o OSM', async () => {
    const elements = [
      node(1, { name: 'Sem Site', shop: 'bakery', phone: '+55 11 91234-5678' }),
      node(2, { name: 'Com Insta', shop: 'bakery', instagram: 'cominsta' }, 0.002),
      node(3, { name: 'Com Site', shop: 'bakery', website: 'https://comsite.com.br' }, 0.003),
      node(4, { name: 'Longe', shop: 'bakery' }, 0.05),
    ];
    const fetchImpl = fakeFetch({ body: { elements } });
    const handle = createHandler({ provider: 'osm', fetchImpl, serveStatic: false });

    const cfg = fakeRes();
    await handle({ method: 'GET', url: '/api/config', headers: {}, socket: {} }, cfg);
    const config = JSON.parse(cfg.body);
    assert.equal(config.provider, 'osm');
    assert.deepEqual(config.features, { ratings: false, density: false });
    assert.equal(config.mapsKey, null);

    const res = fakeRes();
    // Cobertura máxima com 10 tipos passaria do limite no Google; no OSM é uma consulta só.
    const body = { ...CENTER, radius: 1000, types: CATEGORIES.slice(0, 10).map((c) => c.type), density: 3 };
    await handle({ method: 'POST', url: '/api/search', headers: {}, socket: {}, body }, res);
    assert.equal(res.status, 200, res.body);
    const data = JSON.parse(res.body);
    assert.equal(data.provider, 'osm');
    assert.equal(data.stats.requests, 1);
    assert.deepEqual(data.results.map((r) => r.status), ['sem_site', 'presenca_fraca', 'com_site']);
    assert.equal(data.results[0].whatsapp, 'https://wa.me/5511912345678');
    assert.equal(data.results[0].rating, null);
    assert.equal(fetchImpl.calls.length, 1);
  });

  it('falha do Overpass vira erro legível', async () => {
    const handle = createHandler({ provider: 'osm', fetchImpl: fakeFetch({ status: 429 }), serveStatic: false, osmRetryDelays: [] });
    const res = fakeRes();
    await handle({ method: 'POST', url: '/api/search', headers: {}, socket: {}, body: { ...CENTER, radius: 500, types: ['bakery'] } }, res);
    assert.equal(res.status, 429);
    assert.match(JSON.parse(res.body).error, /ocupado/);
  });
});
