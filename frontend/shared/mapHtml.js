// One Leaflet page used by both platforms: an <iframe> on web, a WebView on Android.
// Props arrive as { rsMap: true, routes, markers, car } via postMessage / injected JS.
export const MAP_HTML = `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{margin:0;height:100%;font-family:system-ui,sans-serif}.leaflet-tooltip{font-size:12px}</style>
</head><body><div id="m"></div><script>
document.body.style.background = '#FFF7ED';
var map = L.map('m').setView([10.2, 76.5], 7);
// Standard OpenStreetMap tiles: free, no API key (fair use, attribution required).
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors', maxZoom: 19 }).addTo(map);
var layer = L.layerGroup().addTo(map), fitKey = '';
function update(d) {
  layer.clearLayers();
  var pts = [];
  (d.routes || []).forEach(function (r) {
    L.polyline(r.points, { color: r.color || '#C2410C', weight: r.weight || 5, opacity: r.opacity || 0.9, dashArray: r.dashed ? '6 8' : null }).addTo(layer);
    pts = pts.concat(r.points);
  });
  (d.markers || []).forEach(function (m) {
    var c = L.circleMarker([m.lat, m.lng], { radius: m.radius || 6, color: '#1C1917', weight: 2, fillColor: m.color || '#F97316', fillOpacity: 1 }).addTo(layer);
    if (m.label) c.bindTooltip(m.label, { direction: 'top', permanent: !!m.permanent });
    pts.push([m.lat, m.lng]);
  });
  if (d.car) {
    L.marker([d.car.lat, d.car.lng], { icon: L.divIcon({ html: '<div style="font-size:26px;line-height:26px">&#x1F697;</div>', className: '', iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(layer);
    if (!pts.length) pts.push([d.car.lat, d.car.lng]);
  }
  var key = pts.length + ':' + (pts[0] || '') + ':' + (pts[pts.length - 1] || '');
  if (pts.length && key !== fitKey) { fitKey = key; pts.length > 1 ? map.fitBounds(pts, { padding: [24, 24] }) : map.setView(pts[0], 12); }
}
window.addEventListener('message', function (e) { if (e.data && e.data.rsMap) update(e.data); });
</script></body></html>`;
