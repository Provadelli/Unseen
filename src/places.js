// Cliente mínimo da Places API (New): Nearby Search, Autocomplete e Place Details.
// Docs: https://developers.google.com/maps/documentation/places/web-service/op-overview

const BASE = 'https://places.googleapis.com/v1';
export const NEARBY_ENDPOINT = `${BASE}/places:searchNearby`;
export const AUTOCOMPLETE_ENDPOINT = `${BASE}/places:autocomplete`;
export const DETAILS_ENDPOINT = `${BASE}/places`;

// Só os campos usados pela interface. websiteUri e os telefones colocam a
// consulta na faixa de preço "Nearby Search Enterprise".
export const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.websiteUri',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'places.googleMapsUri',
  'places.primaryType',
  'places.primaryTypeDisplayName',
  'places.businessStatus',
  'places.rating',
  'places.userRatingCount',
].join(',');

// Place Details só precisa do ponto e do endereço: campos da faixa Essentials.
export const DETAILS_FIELD_MASK = 'id,location,formattedAddress';

export class PlacesError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'PlacesError';
    this.status = status;
  }
}

/** Traduz os erros mais comuns da API para mensagens que ajudam a resolver. */
function friendlyMessage(status, apiMessage) {
  if (status === 400) return `A Places API recusou a consulta: ${apiMessage}`;
  if (status === 403) {
    return 'A chave não tem permissão para a Places API (New). Ative a API no Google Cloud e confira as restrições da chave.';
  }
  if (status === 404) return 'Local não encontrado.';
  if (status === 429) return 'Cota da Places API esgotada. Tente de novo mais tarde ou aumente a cota no Google Cloud.';
  return `Erro ${status} na Places API: ${apiMessage}`;
}

async function placesRequest({ url, apiKey, fieldMask, body, fetchImpl = fetch }) {
  const headers = { 'X-Goog-Api-Key': apiKey };
  if (fieldMask) headers['X-Goog-FieldMask'] = fieldMask;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetchImpl(url, {
    method: body ? 'POST' : 'GET',
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    let apiMessage = res.statusText;
    try {
      const data = await res.json();
      apiMessage = data?.error?.message ?? apiMessage;
    } catch {
      /* corpo não é JSON */
    }
    throw new PlacesError(res.status, friendlyMessage(res.status, apiMessage));
  }
  return res.json();
}

/**
 * Busca até 20 lugares de um tipo dentro de um círculo.
 * @param {{ apiKey: string, center: { lat: number, lng: number, radius: number }, type: string, fetchImpl?: typeof fetch }} args
 */
export async function nearbySearch({ apiKey, center, type, fetchImpl, languageCode = 'pt-BR', regionCode = 'BR' }) {
  const data = await placesRequest({
    url: NEARBY_ENDPOINT,
    apiKey,
    fieldMask: FIELD_MASK,
    fetchImpl,
    body: {
      includedTypes: [type],
      maxResultCount: 20,
      rankPreference: 'DISTANCE',
      languageCode,
      regionCode,
      locationRestriction: {
        circle: { center: { latitude: center.lat, longitude: center.lng }, radius: center.radius },
      },
    },
  });
  return Array.isArray(data.places) ? data.places : [];
}

/**
 * Sugestões de locais (bairros, cidades, endereços) enquanto o usuário digita.
 * O token de sessão agrupa as teclas e o Place Details final numa única cobrança de sessão.
 * @returns {Promise<{ id: string, main: string, secondary: string }[]>}
 */
export async function autocomplete({ apiKey, input, sessionToken, fetchImpl, languageCode = 'pt-BR', regionCode = 'br' }) {
  const data = await placesRequest({
    url: AUTOCOMPLETE_ENDPOINT,
    apiKey,
    fetchImpl,
    body: { input, sessionToken, languageCode, includedRegionCodes: [regionCode] },
  });
  return (data.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter(Boolean)
    .map((p) => ({
      id: p.placeId,
      main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? '',
      secondary: p.structuredFormat?.secondaryText?.text ?? '',
    }));
}

/** Coordenadas e endereço do local escolhido no autocomplete. */
export async function placeLocation({ apiKey, placeId, sessionToken, fetchImpl, languageCode = 'pt-BR' }) {
  const params = new URLSearchParams({ languageCode });
  if (sessionToken) params.set('sessionToken', sessionToken);
  const data = await placesRequest({
    url: `${DETAILS_ENDPOINT}/${encodeURIComponent(placeId)}?${params}`,
    apiKey,
    fieldMask: DETAILS_FIELD_MASK,
    fetchImpl,
  });
  return { id: data.id, lat: data.location?.latitude, lng: data.location?.longitude, address: data.formattedAddress ?? '' };
}
