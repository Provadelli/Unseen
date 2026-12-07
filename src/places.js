// Cliente mínimo da Places API (New): Nearby Search.
// Docs: https://developers.google.com/maps/documentation/places/web-service/nearby-search

export const NEARBY_ENDPOINT = 'https://places.googleapis.com/v1/places:searchNearby';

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

export class PlacesError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'PlacesError';
    this.status = status;
  }
}

/** Traduz os erros mais comuns da API para mensagens que ajudam a resolver. */
function friendlyMessage(status, apiMessage) {
  if (status === 400) return `A Places API recusou a busca: ${apiMessage}`;
  if (status === 403) {
    return 'A chave não tem permissão para a Places API (New). Ative a API no Google Cloud e confira as restrições da chave.';
  }
  if (status === 429) return 'Cota da Places API esgotada. Tente de novo mais tarde ou aumente a cota no Google Cloud.';
  return `Erro ${status} na Places API: ${apiMessage}`;
}

/**
 * Busca até 20 lugares de um tipo dentro de um círculo.
 * @param {{ apiKey: string, center: { lat: number, lng: number, radius: number }, type: string, fetchImpl?: typeof fetch }} args
 */
export async function nearbySearch({ apiKey, center, type, fetchImpl = fetch, languageCode = 'pt-BR', regionCode = 'BR' }) {
  const res = await fetchImpl(NEARBY_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': FIELD_MASK,
    },
    body: JSON.stringify({
      includedTypes: [type],
      maxResultCount: 20,
      rankPreference: 'DISTANCE',
      languageCode,
      regionCode,
      locationRestriction: {
        circle: {
          center: { latitude: center.lat, longitude: center.lng },
          radius: center.radius,
        },
      },
    }),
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
  const data = await res.json();
  return Array.isArray(data.places) ? data.places : [];
}
