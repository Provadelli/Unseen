const EARTH_RADIUS_M = 6371000;
const M_PER_DEG_LAT = 111320;
const toRad = (deg) => (deg * Math.PI) / 180;

/** Distância em metros entre dois pontos (fórmula de haversine). */
export function distanceMeters(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Desloca um ponto em metros (leste e norte). Boa precisão para raios de poucos km. */
export function offsetPoint({ lat, lng }, eastMeters, northMeters) {
  return {
    lat: lat + northMeters / M_PER_DEG_LAT,
    lng: lng + eastMeters / (M_PER_DEG_LAT * Math.cos(toRad(lat))),
  };
}

/**
 * Divide o círculo de busca em uma grade density x density de círculos menores.
 * A Nearby Search devolve no máximo 20 lugares por consulta; mais pontos de
 * busca encontram mais comércios em áreas densas, com custo proporcional.
 */
export function buildGrid({ lat, lng, radius, density = 1 }) {
  if (density <= 1) return [{ lat, lng, radius }];
  const cell = (2 * radius) / density;
  const subRadius = Math.ceil((cell * Math.SQRT2) / 2);
  const points = [];
  for (let row = 0; row < density; row++) {
    for (let col = 0; col < density; col++) {
      const east = -radius + cell * (col + 0.5);
      const north = radius - cell * (row + 0.5);
      // descarta células que não tocam o círculo principal
      const nearX = Math.max(Math.abs(east) - cell / 2, 0);
      const nearY = Math.max(Math.abs(north) - cell / 2, 0);
      if (Math.hypot(nearX, nearY) > radius) continue;
      points.push({ ...offsetPoint({ lat, lng }, east, north), radius: subRadius });
    }
  }
  return points;
}
