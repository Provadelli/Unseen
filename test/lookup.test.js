import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { mockAutocomplete, mockPlaceLocation } from '../src/mock.js';
import { AUTOCOMPLETE_ENDPOINT, DETAILS_ENDPOINT, DETAILS_FIELD_MASK } from '../src/places.js';
import { createApp } from '../src/server.js';
import { parseLookup, parsePlaceId } from '../src/validate.js';

async function listen(app) {
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${app.address().port}`;
}

const SESSION = '3f2b8c1e-1111-4a2b-9c3d-123456789abc';

describe('validação da busca de locais', () => {
  it('exige ao menos 2 letras e limita o tamanho', () => {
    assert.equal(parseLookup({ q: 'a' }).ok, false);
    assert.equal(parseLookup({ q: 'x'.repeat(121) }).ok, false);
    assert.deepEqual(parseLookup({ q: '  Pinheiros ' }).value, { q: 'Pinheiros', session: undefined });
  });

  it('recusa sessão e ID de local fora do formato', () => {
    assert.equal(parseLookup({ q: 'Moema', session: 'a b' }).ok, false);
    assert.equal(parsePlaceId({ id: '../etc' }).ok, false);
    assert.equal(parsePlaceId({ id: 'ChIJN1t_tDeuEmsRUsoyG83frY4', session: SESSION }).ok, true);
  });
});

describe('locais do modo demonstração', () => {
  it('encontra bairros sem diferenciar acento e maiúscula', async () => {
    const r = await mockAutocomplete({ input: 'sao paulo' });
    assert.ok(r.length > 0 && r.every((s) => s.secondary === 'São Paulo - SP'));
    assert.equal((await mockAutocomplete({ input: 'CAMBUI' }))[0].main, 'Cambuí');
  });

  it('devolve coordenadas do local escolhido', async () => {
    const loc = await mockPlaceLocation({ placeId: 'mockloc_copacabana' });
    assert.equal(loc.address, 'Copacabana, Rio de Janeiro - RJ');
    assert.ok(Number.isFinite(loc.lat));
  });
});

describe('rotas de local no servidor', () => {
  let mockApp;
  let mockBase;
  let realApp;
  let realBase;
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    if (url === AUTOCOMPLETE_ENDPOINT) {
      return Response.json({
        suggestions: [
          { placePrediction: { placeId: 'ChIJ_pinheiros', text: { text: 'Pinheiros, São Paulo' }, structuredFormat: { mainText: { text: 'Pinheiros' }, secondaryText: { text: 'São Paulo - SP' } } } },
          { queryPrediction: { text: { text: 'pinheiros padaria' } } },
        ],
      });
    }
    return Response.json({ id: 'ChIJ_pinheiros', location: { latitude: -23.567, longitude: -46.702 }, formattedAddress: 'Pinheiros, São Paulo - SP' });
  };

  before(async () => {
    mockApp = createApp({ mock: true });
    mockBase = await listen(mockApp);
    realApp = createApp({ placesKey: 'chave-de-teste', fetchImpl: fakeFetch });
    realBase = await listen(realApp);
  });
  after(() => {
    mockApp.close();
    realApp.close();
  });

  it('modo demonstração: autocomplete e local', async () => {
    const res = await fetch(`${mockBase}/api/autocomplete?q=moema`);
    const { suggestions } = await res.json();
    assert.equal(suggestions[0].id, 'mockloc_moema');
    const place = await (await fetch(`${mockBase}/api/place/mockloc_moema`)).json();
    assert.equal(place.address, 'Moema, São Paulo - SP');
  });

  it('local inexistente responde 404 e entrada inválida responde 400', async () => {
    assert.equal((await fetch(`${mockBase}/api/place/mockloc_naoexiste`)).status, 404);
    assert.equal((await fetch(`${mockBase}/api/autocomplete?q=a`)).status, 400);
  });

  it('com chave: repassa a sessão e devolve só previsões de lugar', async () => {
    const res = await fetch(`${realBase}/api/autocomplete?q=pinheiros&session=${SESSION}`);
    const { suggestions } = await res.json();
    assert.deepEqual(suggestions, [{ id: 'ChIJ_pinheiros', main: 'Pinheiros', secondary: 'São Paulo - SP' }]);
    const sent = JSON.parse(calls.at(-1).init.body);
    assert.equal(sent.sessionToken, SESSION);
    assert.deepEqual(sent.includedRegionCodes, ['br']);
    assert.equal(calls.at(-1).init.headers['X-Goog-Api-Key'], 'chave-de-teste');
  });

  it('com chave: Place Details com máscara mínima e a mesma sessão', async () => {
    const res = await fetch(`${realBase}/api/place/ChIJ_pinheiros?session=${SESSION}`);
    const place = await res.json();
    assert.deepEqual(place, { id: 'ChIJ_pinheiros', lat: -23.567, lng: -46.702, address: 'Pinheiros, São Paulo - SP' });
    const { url, init } = calls.at(-1);
    assert.ok(url.startsWith(`${DETAILS_ENDPOINT}/ChIJ_pinheiros?`));
    assert.ok(url.includes(`sessionToken=${SESSION}`));
    assert.equal(init.method, 'GET');
    assert.equal(init.headers['X-Goog-FieldMask'], DETAILS_FIELD_MASK);
  });
});
