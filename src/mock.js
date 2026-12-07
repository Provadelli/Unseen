// Modo demonstração: gera comércios FICTÍCIOS no formato da Places API,
// para rodar o projeto e os testes sem chave e sem custo.
// Os telefones usam o DDD 00, que não existe, e os sites usam example.com.
import { CATEGORY_SINGULAR } from './categories.js';
import { offsetPoint } from './geo.js';

const NAMES = ['Aurora', 'Bem-Te-Vi', 'Central', 'Da Esquina', 'Do Bairro', 'Estrela', 'Flor de Lis', 'Girassol', 'Ipê', 'Jardim', 'Laranjeira', 'Mirante', 'Nova Era', 'Pioneira', 'Primavera', 'Recanto', 'São Jorge', 'Sabiá', 'Vila Rica', 'Viela'];
const STREETS = ['Rua das Acácias', 'Rua dos Ipês', 'Avenida Brasil', 'Rua Sete de Setembro', 'Rua da Paz', 'Travessa do Comércio', 'Rua das Palmeiras', 'Avenida Central'];

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Gerador pseudoaleatório com semente: a mesma busca sempre dá o mesmo resultado.
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const slugify = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

export async function mockNearbySearch({ center, type }) {
  const seed = hashString(`${center.lat.toFixed(4)}|${center.lng.toFixed(4)}|${center.radius}|${type}`);
  const rand = mulberry32(seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const singular = CATEGORY_SINGULAR.get(type) ?? type;
  const count = 4 + Math.floor(rand() * 9);
  const places = [];

  for (let i = 0; i < count; i++) {
    const angle = rand() * 2 * Math.PI;
    const dist = Math.sqrt(rand()) * center.radius * 0.95;
    const point = offsetPoint(center, Math.cos(angle) * dist, Math.sin(angle) * dist);
    const name = `${singular} ${pick(NAMES)}`;
    const slug = slugify(name);
    const roll = rand();
    const websiteUri =
      roll < 0.45 ? undefined : roll < 0.7 ? `https://www.instagram.com/${slug}` : roll < 0.75 ? `https://wa.me/550090000${String(i).padStart(4, '0')}` : `https://${slug}.example.com`;
    const mobile = rand() < 0.6;
    const local = mobile ? `9${String(Math.floor(rand() * 1e8)).padStart(8, '0')}` : String(3000_0000 + Math.floor(rand() * 1e7));
    const fmt = mobile ? `${local.slice(0, 5)}-${local.slice(5)}` : `${local.slice(0, 4)}-${local.slice(4)}`;

    places.push({
      id: `mock_${seed.toString(36)}_${i}`,
      displayName: { text: name, languageCode: 'pt-BR' },
      formattedAddress: `${pick(STREETS)}, ${10 + Math.floor(rand() * 1990)} (endereço fictício)`,
      location: { latitude: point.lat, longitude: point.lng },
      websiteUri,
      nationalPhoneNumber: rand() < 0.85 ? `(00) ${fmt}` : undefined,
      internationalPhoneNumber: `+55 00 ${fmt}`,
      googleMapsUri: undefined,
      primaryType: type,
      primaryTypeDisplayName: { text: singular, languageCode: 'pt-BR' },
      businessStatus: rand() < 0.04 ? 'CLOSED_PERMANENTLY' : 'OPERATIONAL',
      rating: Math.round((3.5 + rand() * 1.5) * 10) / 10,
      userRatingCount: Math.floor(rand() * 400),
    });
  }
  return places;
}
