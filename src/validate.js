import { CATEGORY_LABELS } from './categories.js';
import { buildGrid } from './geo.js';

export const LIMITS = {
  minRadius: 100,
  maxRadius: 5000,
  maxTypes: 10,
  maxDensity: 3,
};

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Valida o corpo de POST /api/search.
 * @returns {{ ok: true, value: object } | { ok: false, error: string }}
 */
export function parseSearch(body, { maxRequests = 30 } = {}) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Corpo da requisição inválido.' };
  const { lat, lng, radius, types, density = 1 } = body;

  if (!isNum(lat) || lat < -90 || lat > 90) return { ok: false, error: 'Latitude inválida.' };
  if (!isNum(lng) || lng < -180 || lng > 180) return { ok: false, error: 'Longitude inválida.' };
  if (!isNum(radius) || radius < LIMITS.minRadius || radius > LIMITS.maxRadius) {
    return { ok: false, error: `O raio precisa ficar entre ${LIMITS.minRadius} e ${LIMITS.maxRadius} metros.` };
  }
  if (!Array.isArray(types) || types.length === 0) return { ok: false, error: 'Escolha ao menos uma categoria.' };
  const uniqueTypes = [...new Set(types)];
  if (uniqueTypes.length > LIMITS.maxTypes) {
    return { ok: false, error: `Escolha no máximo ${LIMITS.maxTypes} categorias por busca.` };
  }
  const unknown = uniqueTypes.find((t) => !CATEGORY_LABELS.has(t));
  if (unknown !== undefined) return { ok: false, error: `Categoria desconhecida: ${String(unknown).slice(0, 40)}.` };
  if (!Number.isInteger(density) || density < 1 || density > LIMITS.maxDensity) {
    return { ok: false, error: `A cobertura precisa ser de 1 a ${LIMITS.maxDensity}.` };
  }

  const value = { lat, lng, radius: Math.round(radius), types: uniqueTypes, density };
  const requests = estimateRequests(value);
  if (requests > maxRequests) {
    return {
      ok: false,
      error: `Esta busca faria ${requests} consultas e o limite é ${maxRequests}. Reduza as categorias ou a cobertura.`,
    };
  }
  return { ok: true, value };
}

export function estimateRequests({ lat, lng, radius, types, density }) {
  return buildGrid({ lat, lng, radius, density }).length * types.length;
}
