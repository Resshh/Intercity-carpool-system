// Geo helpers. Points are [lat, lng]; distances in km.
const R = 6371;
const rad = (d) => (d * Math.PI) / 180;

export function haversineKm([lat1, lng1], [lat2, lng2]) {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function polylineLengthKm(poly) {
  let km = 0;
  for (let i = 1; i < poly.length; i++) km += haversineKm(poly[i - 1], poly[i]);
  return km;
}

/**
 * Closest point on a polyline.
 * @returns {{ distKm: number, kmAlong: number }} distance from the line, and how far along the line it projects.
 */
export function projectOnPolyline(point, poly) {
  const kx = R * rad(1) * Math.cos(rad(point[0])); // km per degree of lng (local flat approximation)
  const ky = R * rad(1); // km per degree of lat
  let best = { distKm: Infinity, kmAlong: 0 };
  let cum = 0;
  for (let i = 1; i < poly.length; i++) {
    const [aLat, aLng] = poly[i - 1];
    const [bLat, bLng] = poly[i];
    const ax = aLng * kx, ay = aLat * ky, bx = bLng * kx, by = bLat * ky;
    const px = point[1] * kx, py = point[0] * ky;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    const segKm = Math.sqrt(len2);
    if (d < best.distKm) best = { distKm: d, kmAlong: cum + t * segKm };
    cum += segKm;
  }
  return best;
}
