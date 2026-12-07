import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { FIELD_MASK, NEARBY_ENDPOINT } from '../src/places.js';
import { createApp } from '../src/server.js';

async function listen(app) {
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${app.address().port}`;
}

const body = { lat: -23.5503, lng: -46.6339, radius: 1000, types: ['bakery'], density: 1 };
const post = (base, data) =>
  fetch(`${base}/api/search`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

describe('servidor em modo demonstração', () => {
  let app;
  let base;
  before(async () => {
    app = createApp({ mock: true });
    base = await listen(app);
  });
  after(() => app.close());

  it('GET /api/config informa o modo e não expõe chave', async () => {
    const res = await fetch(`${base}/api/config`);
    const data = await res.json();
    assert.equal(data.mock, true);
    assert.equal(data.mapsKey, null);
    assert.ok(data.categories.length > 10);
  });

  it('POST /api/search devolve comércios fictícios classificados', async () => {
    const res = await post(base, body);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.mock, true);
    assert.ok(data.results.length > 0);
    assert.ok(data.results.every((r) => ['sem_site', 'presenca_fraca', 'com_site'].includes(r.status)));
  });

  it('valida a entrada e responde 400', async () => {
    const res = await post(base, { ...body, radius: 10 });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /raio/);
  });

  it('serve a interface com cabeçalhos de segurança', async () => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.ok(res.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });

  it('bloqueia path traversal', async () => {
    const res = await fetch(`${base}/..%2fpackage.json`);
    assert.ok([403, 404].includes(res.status));
  });
});

describe('servidor com a Places API (fetch simulado)', () => {
  let app;
  let base;
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    if (JSON.parse(init.body).includedTypes[0] === 'cafe') {
      return new Response(JSON.stringify({ error: { message: 'API key not valid' } }), { status: 403 });
    }
    return Response.json({
      places: [
        {
          id: 'ChIJ_teste',
          displayName: { text: 'Padaria Teste' },
          location: { latitude: -23.551, longitude: -46.634 },
          internationalPhoneNumber: '+55 11 98765-4321',
        },
      ],
    });
  };

  before(async () => {
    app = createApp({ placesKey: 'chave-de-teste', fetchImpl: fakeFetch });
    base = await listen(app);
  });
  after(() => app.close());

  it('chama a Nearby Search com chave no cabeçalho e máscara de campos', async () => {
    const res = await post(base, body);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.mock, false);
    assert.equal(data.results[0].status, 'sem_site');
    assert.equal(data.results[0].whatsapp, 'https://wa.me/5511987654321');

    const { url, init } = calls.at(-1);
    assert.equal(url, NEARBY_ENDPOINT);
    assert.equal(init.headers['X-Goog-Api-Key'], 'chave-de-teste');
    assert.equal(init.headers['X-Goog-FieldMask'], FIELD_MASK);
    const sent = JSON.parse(init.body);
    assert.equal(sent.maxResultCount, 20);
    assert.equal(sent.locationRestriction.circle.radius, 1000);
  });

  it('traduz erro 403 da API em mensagem útil (502)', async () => {
    const res = await post(base, { ...body, types: ['cafe'] });
    assert.equal(res.status, 502);
    assert.match((await res.json()).error, /não tem permissão/);
  });
});
