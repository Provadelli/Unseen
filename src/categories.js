// Tipos da Places API (New), Tabela A, escolhidos por serem negócios locais
// que costumam precisar de site e muitas vezes ainda não têm.
// Referência: https://developers.google.com/maps/documentation/places/web-service/place-types
export const CATEGORIES = [
  { type: 'restaurant', label: 'Restaurantes', singular: 'Restaurante' },
  { type: 'cafe', label: 'Cafés', singular: 'Café' },
  { type: 'bakery', label: 'Padarias', singular: 'Padaria' },
  { type: 'bar', label: 'Bares', singular: 'Bar' },
  { type: 'beauty_salon', label: 'Salões de beleza', singular: 'Salão' },
  { type: 'barber_shop', label: 'Barbearias', singular: 'Barbearia' },
  { type: 'dentist', label: 'Dentistas', singular: 'Odonto' },
  { type: 'veterinary_care', label: 'Veterinários', singular: 'Clínica Veterinária' },
  { type: 'pet_store', label: 'Pet shops', singular: 'Pet Shop' },
  { type: 'gym', label: 'Academias', singular: 'Academia' },
  { type: 'car_repair', label: 'Oficinas mecânicas', singular: 'Auto Mecânica' },
  { type: 'car_wash', label: 'Lava-rápidos', singular: 'Lava-Rápido' },
  { type: 'clothing_store', label: 'Lojas de roupa', singular: 'Boutique' },
  { type: 'florist', label: 'Floriculturas', singular: 'Floricultura' },
  { type: 'hardware_store', label: 'Materiais de construção', singular: 'Materiais de Construção' },
  { type: 'furniture_store', label: 'Lojas de móveis', singular: 'Móveis' },
  { type: 'real_estate_agency', label: 'Imobiliárias', singular: 'Imobiliária' },
  { type: 'accounting', label: 'Contabilidade', singular: 'Contabilidade' },
  { type: 'laundry', label: 'Lavanderias', singular: 'Lavanderia' },
  { type: 'electrician', label: 'Eletricistas', singular: 'Elétrica' },
  { type: 'plumber', label: 'Encanadores', singular: 'Hidráulica' },
  { type: 'locksmith', label: 'Chaveiros', singular: 'Chaveiro' },
];

export const CATEGORY_LABELS = new Map(CATEGORIES.map((c) => [c.type, c.label]));
export const CATEGORY_SINGULAR = new Map(CATEGORIES.map((c) => [c.type, c.singular]));
