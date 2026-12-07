// Tipos da Places API (New), Tabela A, escolhidos por serem negócios locais
// que costumam precisar de site e muitas vezes ainda não têm.
// Referência: https://developers.google.com/maps/documentation/places/web-service/place-types
export const CATEGORY_GROUPS = [
  { id: 'alimentacao', label: 'Alimentação' },
  { id: 'beleza', label: 'Beleza e bem-estar' },
  { id: 'saude', label: 'Saúde e pets' },
  { id: 'automotivo', label: 'Automotivo' },
  { id: 'lojas', label: 'Lojas' },
  { id: 'servicos', label: 'Serviços' },
];

export const CATEGORIES = [
  { type: 'restaurant', group: 'alimentacao', label: 'Restaurantes', singular: 'Restaurante' },
  { type: 'cafe', group: 'alimentacao', label: 'Cafés', singular: 'Café' },
  { type: 'bakery', group: 'alimentacao', label: 'Padarias', singular: 'Padaria' },
  { type: 'bar', group: 'alimentacao', label: 'Bares', singular: 'Bar' },
  { type: 'beauty_salon', group: 'beleza', label: 'Salões de beleza', singular: 'Salão' },
  { type: 'barber_shop', group: 'beleza', label: 'Barbearias', singular: 'Barbearia' },
  { type: 'dentist', group: 'saude', label: 'Dentistas', singular: 'Odonto' },
  { type: 'veterinary_care', group: 'saude', label: 'Veterinários', singular: 'Clínica Veterinária' },
  { type: 'pet_store', group: 'saude', label: 'Pet shops', singular: 'Pet Shop' },
  { type: 'gym', group: 'beleza', label: 'Academias', singular: 'Academia' },
  { type: 'car_repair', group: 'automotivo', label: 'Oficinas mecânicas', singular: 'Auto Mecânica' },
  { type: 'car_wash', group: 'automotivo', label: 'Lava-rápidos', singular: 'Lava-Rápido' },
  { type: 'clothing_store', group: 'lojas', label: 'Lojas de roupa', singular: 'Boutique' },
  { type: 'florist', group: 'lojas', label: 'Floriculturas', singular: 'Floricultura' },
  { type: 'hardware_store', group: 'lojas', label: 'Materiais de construção', singular: 'Materiais de Construção' },
  { type: 'furniture_store', group: 'lojas', label: 'Lojas de móveis', singular: 'Móveis' },
  { type: 'real_estate_agency', group: 'servicos', label: 'Imobiliárias', singular: 'Imobiliária' },
  { type: 'accounting', group: 'servicos', label: 'Contabilidade', singular: 'Contabilidade' },
  { type: 'laundry', group: 'servicos', label: 'Lavanderias', singular: 'Lavanderia' },
  { type: 'electrician', group: 'servicos', label: 'Eletricistas', singular: 'Elétrica' },
  { type: 'plumber', group: 'servicos', label: 'Encanadores', singular: 'Hidráulica' },
  { type: 'locksmith', group: 'servicos', label: 'Chaveiros', singular: 'Chaveiro' },
];

export const CATEGORY_LABELS = new Map(CATEGORIES.map((c) => [c.type, c.label]));
export const CATEGORY_SINGULAR = new Map(CATEGORIES.map((c) => [c.type, c.singular]));
