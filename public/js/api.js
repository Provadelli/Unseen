// Chamadas ao servidor do Unseen. A chave da Places API nunca passa pelo navegador.

async function request(url, options = {}) {
  let res;
  try {
    res = await fetch(url, options);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Sem conexão com o servidor. Confira sua internet e tente de novo.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error ?? `Erro ${res.status}.`);
    err.status = res.status;
    err.fallback = data.fallback;
    err.code = data.code;
    throw err;
  }
  return data;
}

export const getConfig = () => request('/api/config');

export function getSuggestions(q, session, signal) {
  const params = new URLSearchParams({ q });
  if (session) params.set('session', session);
  return request(`/api/autocomplete?${params}`, { signal }).then((d) => d.suggestions);
}

export function getPlace(id, session) {
  const params = session ? `?${new URLSearchParams({ session })}` : '';
  return request(`/api/place/${encodeURIComponent(id)}${params}`);
}

export function searchBusinesses(query, signal) {
  return request('/api/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(query),
    signal,
  });
}

/** Token de sessão do Autocomplete: agrupa a digitação e o Place Details numa cobrança. */
export function newSessionToken() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}
