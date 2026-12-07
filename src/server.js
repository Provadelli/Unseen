import { createHash, timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CATEGORIES, CATEGORY_GROUPS } from '../public/core/categories.js';
import { mockAutocomplete, mockNearbySearch, mockPlaceLocation } from './mock.js';
import { OsmError, osmAutocomplete, osmSearch } from '../public/core/osm.js';
import { GeoapifyError, geoapifySearch } from './geoapify.js';
import { autocomplete, nearbySearch, placeLocation } from './places.js';
import { searchBusinesses, searchBusinessesOsm } from '../public/core/search.js';
import { LIMITS, parseLookup, parsePlaceId, parseSearch } from './validate.js';

const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

// Política de conteúdo compatível com a Maps JavaScript API (modelo "allowlist" da documentação do Google)
// e com o Leaflet (unpkg, com SRI) e os blocos de mapa do OpenStreetMap.
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://unpkg.com https://*.googleapis.com https://*.gstatic.com *.google.com https://*.ggpht.com *.googleusercontent.com blob:",
  "img-src 'self' https://tile.openstreetmap.org https://*.googleapis.com https://*.gstatic.com *.google.com *.googleusercontent.com data:",
  "frame-src *.google.com",
  "connect-src 'self' https://overpass-api.de https://overpass.kumi.systems https://maps.mail.ru https://nominatim.openstreetmap.org https://*.googleapis.com *.google.com https://*.gstatic.com data: blob:",
  "font-src 'self' https://fonts.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://unpkg.com https://fonts.googleapis.com",
  "worker-src blob:",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=()',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
}

function sendJson(res, status, data, headers = {}) {
  send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
}

async function readJsonBody(req, maxBytes = 10_000) {
  // No Vercel o corpo já chega lido em req.body; no Node puro, lemos o fluxo.
  if (req.body !== undefined) {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(raw) > maxBytes) throw Object.assign(new Error('Corpo grande demais.'), { status: 413 });
    try {
      return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    } catch {
      throw Object.assign(new Error('JSON inválido.'), { status: 400 });
    }
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error('Corpo grande demais.'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('JSON inválido.'), { status: 400 });
  }
}

/** Limite simples por IP, em memória: protege a cota se o servidor ficar exposto. */
function createRateLimiter({ max, windowMs }) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    return true;
  };
}

async function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const filePath = path.resolve(PUBLIC_DIR, `.${rel}`);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Proibido');
  try {
    const data = await readFile(filePath);
    const type = MIME[path.extname(filePath)] ?? 'application/octet-stream';
    // HTML sem cache: assim o navegador sempre recebe a política de segurança (CSP) atual.
    send(res, 200, data, { 'Content-Type': type, 'Cache-Control': type.startsWith('text/html') ? 'no-store' : 'no-cache' });
  } catch {
    send(res, 404, 'Não encontrado', { 'Content-Type': 'text/plain; charset=utf-8' });
  }
}

/** Compara senhas em tempo constante, para não vazar o tamanho do acerto. */
function samePassword(given, expected) {
  const a = createHash('sha256').update(String(given)).digest();
  const b = createHash('sha256').update(String(expected)).digest();
  return timingSafeEqual(a, b);
}

/** Senha da API por HTTP Basic (qualquer usuário). Protege a cota quando o app está na internet. */
function authorized(req, password) {
  if (!password) return true;
  const header = req.headers.authorization ?? '';
  if (!header.startsWith('Basic ')) return false;
  const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  return samePassword(decoded.slice(decoded.indexOf(':') + 1), password);
}

function clientIp(req, trustProxy) {
  if (trustProxy) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress ?? 'local';
}

/** Lê a configuração das variáveis de ambiente (servidor local e Vercel). */
export function optionsFromEnv(env = process.env, { forceMock = false } = {}) {
  const mock = forceMock || env.MOCK === '1';
  const placesKey = mock ? undefined : env.GOOGLE_PLACES_API_KEY || undefined;
  const geoapifyKey = mock ? undefined : env.GEOAPIFY_API_KEY || undefined;
  // Sem chave do Google: Geoapify (grátis, com cadastro sem cartão) ou OpenStreetMap direto (sem cadastro).
  const provider = mock ? 'mock' : placesKey ? 'google' : geoapifyKey ? 'geoapify' : 'osm';
  return {
    provider,
    placesKey,
    geoapifyKey,
    userAgent: env.OSM_USER_AGENT || undefined,
    browserKey: env.GOOGLE_MAPS_BROWSER_KEY || undefined,
    maxRequests: Number(env.MAX_REQUESTS_PER_SEARCH) || 30,
    password: env.APP_PASSWORD || undefined,
  };
}

/**
 * Cria o tratador de requisições, usado pelo servidor local e pela função do Vercel.
 * @param {{ placesKey?: string, browserKey?: string, mock?: boolean, maxRequests?: number, rateLimit?: number,
 *   lookupRateLimit?: number, password?: string, trustProxy?: boolean, serveStatic?: boolean, fetchImpl?: typeof fetch }} options
 */
export function createHandler(options = {}) {
  /** 'google' (Places API), 'osm' (OpenStreetMap, grátis) ou 'mock' (dados fictícios). */
  const provider = options.provider ?? ((options.mock ?? !options.placesKey) ? 'mock' : 'google');
  const mock = provider === 'mock';
  const geoapify = provider === 'geoapify';
  // Geoapify e OSM usam os mesmos dados abertos: sem avaliações, uma consulta por busca.
  const osm = provider === 'osm' || geoapify;
  const maxRequests = options.maxRequests ?? 30;
  const allow = createRateLimiter({ max: options.rateLimit ?? 20, windowMs: 10 * 60 * 1000 });

  // O autocomplete dispara a cada pausa na digitação: limite próprio, mais folgado.
  const allowLookup = createRateLimiter({ max: options.lookupRateLimit ?? 200, windowMs: 10 * 60 * 1000 });
  const { placesKey: apiKey, fetchImpl, userAgent } = options;
  const osmOpts = { ...(fetchImpl && { fetchImpl }), ...(userAgent && { userAgent }), ...(options.osmRetryDelays && { retryDelays: options.osmRetryDelays }) };

  const fetchPlaces = mock ? mockNearbySearch : ({ center, type }) => nearbySearch({ apiKey, center, type, fetchImpl });
  const runSearch = geoapify
    ? (query) => searchBusinessesOsm(query, (q) => geoapifySearch(q, { apiKey: options.geoapifyKey, ...(fetchImpl && { fetchImpl }) }))
    : osm
    ? (query) => searchBusinessesOsm(query, (q) => osmSearch(q, osmOpts))
    : (query) => searchBusinesses(query, fetchPlaces);
  const suggest = mock ? mockAutocomplete
    : osm ? ({ input }) => osmAutocomplete({ input, ...osmOpts })
    : (args) => autocomplete({ apiKey, fetchImpl, ...args });
  const locate = mock ? mockPlaceLocation
    : osm ? async () => { throw new OsmError(404, 'Escolha o local de novo na lista de sugestões.'); }
    : (args) => placeLocation({ apiKey, fetchImpl, ...args });

  const serveFiles = options.serveStatic ?? true;

  return async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const { pathname } = url;
    const ip = clientIp(req, options.trustProxy);
    try {
      if (pathname.startsWith('/api/') && !authorized(req, options.password)) {
        return sendJson(res, 401, { error: 'Senha necessária.' }, { 'WWW-Authenticate': 'Basic realm="Unseen", charset="UTF-8"' });
      }
      if (pathname === '/api/config' && req.method === 'GET') {
        return sendJson(res, 200, {
          mock,
          provider,
          // O OSM não tem avaliações, e uma única consulta cobre a área toda.
          features: { ratings: !osm, density: !osm },
          mapsKey: osm ? null : options.browserKey || null,
          categories: CATEGORIES.map(({ type, label, group }) => ({ type, label, group })),
          groups: CATEGORY_GROUPS,
          limits: { ...LIMITS, maxRequests },
        });
      }
      if (pathname === '/api/autocomplete' && req.method === 'GET') {
        const parsed = parseLookup({ q: url.searchParams.get('q'), session: url.searchParams.get('session') });
        if (!parsed.ok) return sendJson(res, 400, { error: parsed.error });
        if (!allowLookup(ip)) return sendJson(res, 429, { error: 'Muitas consultas em pouco tempo. Espere alguns minutos.' });
        const suggestions = await suggest({ input: parsed.value.q, sessionToken: parsed.value.session });
        return sendJson(res, 200, { suggestions });
      }
      const placeMatch = pathname.match(/^\/api\/place\/([^/]+)$/);
      if (placeMatch && req.method === 'GET') {
        const parsed = parsePlaceId({ id: decodeURIComponent(placeMatch[1]), session: url.searchParams.get('session') });
        if (!parsed.ok) return sendJson(res, 400, { error: parsed.error });
        if (!allowLookup(ip)) return sendJson(res, 429, { error: 'Muitas consultas em pouco tempo. Espere alguns minutos.' });
        const place = await locate({ placeId: parsed.value.id, sessionToken: parsed.value.session });
        if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) return sendJson(res, 404, { error: 'Local não encontrado.' });
        return sendJson(res, 200, place);
      }
      if (pathname === '/api/search') {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Use POST.' });
        if (!allow(ip)) {
          return sendJson(res, 429, { error: 'Muitas buscas em pouco tempo. Espere alguns minutos.' });
        }
        const body = await readJsonBody(req);
        // No OSM a busca é uma consulta só: a cobertura não muda o custo.
        const parsed = parseSearch(osm && body && typeof body === 'object' ? { ...body, density: 1 } : body, { maxRequests: osm ? Infinity : maxRequests });
        if (!parsed.ok) return sendJson(res, 400, { error: parsed.error });
        const result = await runSearch(parsed.value);
        return sendJson(res, 200, { mock, provider, query: parsed.value, ...result });
      }
      if (pathname.startsWith('/api/') || !serveFiles) return sendJson(res, 404, { error: 'Rota não encontrada.' });
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Método não permitido');
      return serveStatic(req, res);
    } catch (error) {
      // Erros da Places API viram 502 (falha do serviço de origem); erros de corpo mantêm 400/413.
      if (error.name === 'PlacesError') return sendJson(res, 502, { error: error.message });
      // fallback: o navegador tenta os servidores públicos do OSM quando a Geoapify falha.
      if (error instanceof GeoapifyError) return sendJson(res, error.status, { error: error.message, code: error.code, fallback: 'osm' });
      if (error instanceof OsmError) return sendJson(res, [404, 429, 504].includes(error.status) ? error.status : 502, { error: error.message });
      if (error.status) return sendJson(res, error.status, { error: error.message });
      console.error(error);
      return sendJson(res, 500, { error: 'Erro inesperado no servidor.' });
    }
  };
}

/** Servidor HTTP local. */
export function createApp(options = {}) {
  return http.createServer(createHandler(options));
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const options = optionsFromEnv(process.env, { forceMock: process.argv.includes('--mock') });
  const port = Number(process.env.PORT) || 3000;
  const app = createApp(options);
  app.listen(port, () => {
    const mode = { google: 'Places API (Google)', geoapify: 'Geoapify (gratuito)', osm: 'OpenStreetMap (gratuito)', mock: 'demonstração (dados fictícios)' }[options.provider];
    console.log(`Unseen em http://localhost:${port} | modo: ${mode}`);
  });
}
