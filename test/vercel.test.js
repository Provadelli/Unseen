import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createApp, createHandler, optionsFromEnv } from '../src/server.js';

async function listen(app) {
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${app.address().port}`;
}

/** Resposta falsa, no formato que o Vercel entrega à função. */
function fakeRes() {
  return {
    status: 0,
    headers: {},
    body: '',
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(body) { this.body = String(body ?? ''); },
  };
}

describe('configuração por variáveis de ambiente', () => {
  it('sem chave não usa a Places API; MOCK=1 desliga a chave', () => {
    assert.equal(optionsFromEnv({}).placesKey, undefined);
    assert.equal(optionsFromEnv({ GOOGLE_PLACES_API_KEY: 'k' }).placesKey, 'k');
    assert.equal(optionsFromEnv({ GOOGLE_PLACES_API_KEY: 'k', MOCK: '1' }).placesKey, undefined);
    assert.equal(optionsFromEnv({ GOOGLE_PLACES_API_KEY: 'k' }, { forceMock: true }).placesKey, undefined);
    assert.equal(optionsFromEnv({ MAX_REQUESTS_PER_SEARCH: '12' }).maxRequests, 12);
  });
});

describe('senha da API (APP_PASSWORD)', () => {
  let app;
  let base;
  before(async () => {
    app = createApp({ mock: true, password: 'segredo-teste' });
    base = await listen(app);
  });
  after(() => app.close());

  const basic = (pass) => `Basic ${Buffer.from(`qualquer:${pass}`).toString('base64')}`;

  it('sem senha responde 401 e pede Basic', async () => {
    const res = await fetch(`${base}/api/config`);
    assert.equal(res.status, 401);
    assert.match(res.headers.get('www-authenticate'), /^Basic realm="Unseen"/);
  });

  it('senha errada é recusada e a certa passa', async () => {
    assert.equal((await fetch(`${base}/api/config`, { headers: { Authorization: basic('errada') } })).status, 401);
    assert.equal((await fetch(`${base}/api/config`, { headers: { Authorization: basic('segredo-teste') } })).status, 200);
  });

  it('a interface estática continua aberta', async () => {
    assert.equal((await fetch(`${base}/`)).status, 200);
  });
});

describe('tratador no formato do Vercel', () => {
  it('aceita corpo já lido em req.body e não serve arquivos', async () => {
    const handle = createHandler({ mock: true, serveStatic: false, trustProxy: true });
    const req = {
      method: 'POST',
      url: '/api/search',
      headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' },
      socket: {},
      body: { lat: -23.5503, lng: -46.6339, radius: 1000, types: ['bakery'], density: 1 },
    };
    const res = fakeRes();
    await handle(req, res);
    assert.equal(res.status, 200);
    assert.ok(JSON.parse(res.body).results.length > 0);

    const page = fakeRes();
    await handle({ method: 'GET', url: '/', headers: {}, socket: {} }, page);
    assert.equal(page.status, 404);
  });

  it('limite por IP usa x-forwarded-for só quando confia no proxy', async () => {
    const handle = createHandler({ mock: true, serveStatic: false, trustProxy: true, rateLimit: 1 });
    const body = { lat: -23.5503, lng: -46.6339, radius: 1000, types: ['bakery'], density: 1 };
    const call = async (ip) => {
      const res = fakeRes();
      await handle({ method: 'POST', url: '/api/search', headers: { 'x-forwarded-for': ip }, socket: {}, body }, res);
      return res.status;
    };
    assert.equal(await call('198.51.100.1'), 200);
    assert.equal(await call('198.51.100.1'), 429);
    assert.equal(await call('198.51.100.2'), 200);
  });

  it('as funções em api/ exportam o tratador', async () => {
    for (const file of ['config', 'search', 'autocomplete', 'place/[id]']) {
      const mod = await import(`../api/${file}.js`);
      assert.equal(typeof mod.default, 'function', file);
    }
  });
});
