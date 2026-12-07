import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CATEGORIES } from '../public/core/categories.js';
import { GEOAPIFY_CATEGORIES, geoapifySearch, geoapifyToPlace } from '../src/geoapify.js';
import { createHandler, optionsFromEnv } from '../src/server.js';

const CENTER = { lat: -23.5617, lng: -46.6826 };
const KEY = 'chave-de-teste';

const feature = (id, props, raw, d = 0.001) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [CENTER.lng, CENTER.lat + d] },
  properties: { place_id: `p${id}`, ...props, ...(raw && { datasource: { sourcename: 'openstreetmap', raw: { osm_type: 'n', osm_id: id, ...raw } } }) },
});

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

describe('Geoapify', () => {
  it('toda categoria do Unseen tem mapeamento', () => {
    for (const c of CATEGORIES) assert.ok(GEOAPIFY_CATEGORIES[c.type], c.type);
  });

  it('usa as tags brutas do OSM quando vêm na resposta', () => {
    const place = geoapifyToPlace(
      feature(10, { name: 'Padaria X', categories: ['commercial.food_and_drink.bakery'] }, { name: 'Padaria X', shop: 'bakery', instagram: 'padariax' }),
      ['bakery'],
    );
    assert.equal(place.displayName.text, 'Padaria X');
    assert.equal(place.id, 'osm_n10');
    assert.match(place.websiteUri, /instagram\.com\/padariax/);
  });

  it('sem tags brutas, decide o tipo pelas categorias da Geoapify', () => {
    const place = geoapifyToPlace(
      feature(11, { name: 'Salão Y', categories: ['service', 'service.beauty', 'service.beauty.hairdresser'], contact: { phone: '+55 11 3333-4444' } }),
      ['barber_shop'],
    );
    assert.ok(place);
    assert.equal(place.displayName.text, 'Salão Y');
  });

  it('descarta redes (brand) e itens sem nome', () => {
    assert.equal(geoapifyToPlace(feature(12, { name: 'McX', brand: 'McX', categories: ['catering.fast_food'] }), ['restaurant']), null);
    assert.equal(geoapifyToPlace(feature(13, { categories: ['catering.cafe'] }), ['cafe']), null);
  });

  it('faz uma chamada só, com categorias, círculo e chave', async () => {
    const fetchImpl = fakeFetch({ body: { features: [] } });
    await geoapifySearch({ ...CENTER, radius: 800, types: ['bar', 'cafe'] }, { apiKey: KEY, fetchImpl });
    assert.equal(fetchImpl.calls.length, 1);
    const url = new URL(fetchImpl.calls[0].url);
    assert.equal(url.searchParams.get('categories'), 'catering.bar,catering.pub,catering.cafe');
    assert.equal(url.searchParams.get('filter'), 'circle:-46.682600,-23.561700,800');
    assert.equal(url.searchParams.get('apiKey'), KEY);
  });

  it('cota esgotada vira 429 com pedido de fallback para o OSM', async () => {
    const handle = createHandler({ provider: 'geoapify', geoapifyKey: KEY, fetchImpl: fakeFetch({ status: 429 }), serveStatic: false });
    const res = fakeRes();
    await handle({ method: 'POST', url: '/api/search', headers: {}, socket: {}, body: { ...CENTER, radius: 500, types: ['bakery'] } }, res);
    assert.equal(res.status, 429);
    const body = JSON.parse(res.body);
    assert.equal(body.code, 'quota');
    assert.equal(body.fallback, 'osm');
    assert.doesNotMatch(res.body, new RegExp(KEY));
  });

  it('config e busca pelo servidor', async () => {
    const features = [
      feature(1, { name: 'Sem Site', categories: ['commercial.food_and_drink.bakery'] }, { name: 'Sem Site', shop: 'bakery' }),
      feature(2, { name: 'Com Site', website: 'https://comsite.com.br', categories: ['commercial.food_and_drink.bakery'] }, null, 0.002),
    ];
    const handle = createHandler({ provider: 'geoapify', geoapifyKey: KEY, fetchImpl: fakeFetch({ body: { features } }), serveStatic: false });
    const cfg = fakeRes();
    await handle({ method: 'GET', url: '/api/config', headers: {}, socket: {} }, cfg);
    const config = JSON.parse(cfg.body);
    assert.equal(config.provider, 'geoapify');
    assert.deepEqual(config.features, { ratings: false, density: false });
    assert.doesNotMatch(cfg.body, new RegExp(KEY));

    const res = fakeRes();
    await handle({ method: 'POST', url: '/api/search', headers: {}, socket: {}, body: { ...CENTER, radius: 1000, types: ['bakery'], density: 3 } }, res);
    assert.equal(res.status, 200, res.body);
    const data = JSON.parse(res.body);
    assert.equal(data.provider, 'geoapify');
    assert.deepEqual(data.results.map((r) => r.status), ['sem_site', 'com_site']);
  });

  it('GEOAPIFY_API_KEY ativa o provedor; Google tem prioridade', () => {
    assert.equal(optionsFromEnv({ GEOAPIFY_API_KEY: 'x' }).provider, 'geoapify');
    assert.equal(optionsFromEnv({ GEOAPIFY_API_KEY: 'x', GOOGLE_PLACES_API_KEY: 'y' }).provider, 'google');
    assert.equal(optionsFromEnv({}).provider, 'osm');
  });
});
