import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyWebsite } from '../public/core/classify.js';
import { buildGrid, distanceMeters } from '../public/core/geo.js';
import { mockNearbySearch } from '../src/mock.js';
import { whatsappLink } from '../public/core/phone.js';
import { searchBusinesses } from '../public/core/search.js';
import { estimateRequests, parseSearch } from '../src/validate.js';

const SE = { lat: -23.5503, lng: -46.6339 };

describe('classifyWebsite', () => {
  it('marca ausência de site', () => {
    assert.equal(classifyWebsite(undefined).status, 'sem_site');
    assert.equal(classifyWebsite('   ').status, 'sem_site');
    assert.equal(classifyWebsite('não é url').status, 'sem_site');
  });

  it('marca redes sociais, WhatsApp e agregadores como presença fraca', () => {
    for (const url of [
      'https://www.instagram.com/padaria',
      'https://m.facebook.com/loja',
      'https://linktr.ee/salao',
      'https://wa.me/5511999999999',
      'https://api.whatsapp.com/send?phone=55',
      'https://www.ifood.com.br/delivery/sao-paulo-sp/x',
      'https://padaria.business.site/',
    ]) {
      assert.equal(classifyWebsite(url).status, 'presenca_fraca', url);
    }
  });

  it('reconhece site próprio e devolve o host sem www', () => {
    assert.deepEqual(classifyWebsite('https://www.padariaaurora.com.br/contato'), {
      status: 'com_site',
      host: 'padariaaurora.com.br',
    });
  });

  it('não confunde domínios parecidos com redes sociais', () => {
    assert.equal(classifyWebsite('https://notinstagram.com').status, 'com_site');
  });
});

describe('whatsappLink', () => {
  it('gera link para celular brasileiro', () => {
    assert.equal(whatsappLink('+55 11 98765-4321'), 'https://wa.me/5511987654321');
  });
  it('ignora fixo, outro país e vazio', () => {
    assert.equal(whatsappLink('+55 11 3333-4444'), null);
    assert.equal(whatsappLink('+1 415-555-0100'), null);
    assert.equal(whatsappLink(undefined), null);
  });
});

describe('geo', () => {
  it('calcula distância conhecida (Sé até Paulista/Masp ≈ 2,9 km)', () => {
    const masp = { lat: -23.5614, lng: -46.6559 };
    const d = distanceMeters(SE, masp);
    assert.ok(d > 2500 && d < 3000, `distância ${d}`);
  });

  it('cobertura 1, 2 e 3 geram 1, 4 e 9 pontos que cobrem o raio', () => {
    for (const density of [1, 2, 3]) {
      const grid = buildGrid({ ...SE, radius: 1000, density });
      assert.equal(grid.length, density * density);
      for (const p of grid) assert.ok(distanceMeters(SE, p) <= 1000, 'centro da célula dentro do raio');
    }
  });
});

describe('parseSearch', () => {
  const valid = { lat: SE.lat, lng: SE.lng, radius: 1000, types: ['bakery'], density: 1 };

  it('aceita uma busca válida', () => {
    const r = parseSearch(valid);
    assert.equal(r.ok, true);
    assert.deepEqual(r.value.types, ['bakery']);
  });

  it('recusa coordenadas, raio, categorias e cobertura inválidos', () => {
    assert.equal(parseSearch({ ...valid, lat: 91 }).ok, false);
    assert.equal(parseSearch({ ...valid, lng: 'x' }).ok, false);
    assert.equal(parseSearch({ ...valid, radius: 50 }).ok, false);
    assert.equal(parseSearch({ ...valid, radius: 50001 }).ok, false);
    assert.equal(parseSearch({ ...valid, types: [] }).ok, false);
    assert.equal(parseSearch({ ...valid, types: ['casino'] }).ok, false);
    assert.equal(parseSearch({ ...valid, density: 4 }).ok, false);
    assert.equal(parseSearch(null).ok, false);
  });

  it('bloqueia buscas acima do limite de consultas', () => {
    const big = { ...valid, types: ['bakery', 'cafe', 'bar', 'gym'], density: 3 };
    assert.equal(estimateRequests(big), 36);
    const r = parseSearch(big, { maxRequests: 30 });
    assert.equal(r.ok, false);
    assert.match(r.error, /36 consultas/);
  });
});

describe('searchBusinesses', () => {
  const query = { ...SE, radius: 1000, types: ['bakery', 'cafe'], density: 1 };
  const place = (id, extra = {}) => ({
    id,
    displayName: { text: `Lugar ${id}` },
    location: { latitude: SE.lat + 0.001, longitude: SE.lng },
    businessStatus: 'OPERATIONAL',
    ...extra,
  });

  it('remove duplicados, fechados e fora do raio, e ordena sem site primeiro', async () => {
    const fetchPlaces = async ({ type }) =>
      type === 'bakery'
        ? [
            place('a', { websiteUri: 'https://a.com.br' }),
            place('b'),
            place('c', { businessStatus: 'CLOSED_PERMANENTLY' }),
            place('longe', { location: { latitude: SE.lat + 0.05, longitude: SE.lng } }),
          ]
        : [place('b'), place('d', { websiteUri: 'https://instagram.com/d' })];

    const out = await searchBusinesses(query, fetchPlaces);
    assert.deepEqual(out.results.map((r) => r.id), ['b', 'd', 'a']);
    assert.deepEqual(out.stats.counts, { sem_site: 1, presenca_fraca: 1, com_site: 1 });
    assert.equal(out.stats.requests, 2);
  });

  it('conta consultas que bateram no teto de 20 resultados', async () => {
    const twenty = Array.from({ length: 20 }, (_, i) => place(`p${i}`));
    const out = await searchBusinesses({ ...query, types: ['bakery'] }, async () => twenty);
    assert.equal(out.stats.saturatedRequests, 1);
  });

  it('segue com resultado parcial se parte das consultas falhar', async () => {
    const out = await searchBusinesses(query, async ({ type }) => {
      if (type === 'cafe') throw new Error('cota');
      return [place('x')];
    });
    assert.equal(out.results.length, 1);
    assert.equal(out.stats.failedRequests, 1);
    assert.deepEqual(out.warnings, ['cota']);
  });

  it('lança erro se todas as consultas falharem', async () => {
    await assert.rejects(
      searchBusinesses(query, async () => {
        throw new Error('chave inválida');
      }),
      /chave inválida/,
    );
  });
});

describe('mockNearbySearch', () => {
  it('é determinístico e fica dentro do raio', async () => {
    const center = { ...SE, radius: 800 };
    const a = await mockNearbySearch({ center, type: 'bakery' });
    const b = await mockNearbySearch({ center, type: 'bakery' });
    assert.deepEqual(a, b);
    assert.ok(a.length >= 4 && a.length <= 12);
    for (const p of a) {
      assert.ok(distanceMeters(SE, { lat: p.location.latitude, lng: p.location.longitude }) <= 800);
      assert.match(p.internationalPhoneNumber, /^\+55 00 /, 'telefone fictício com DDD 00');
    }
  });
});
