// Family share link: read-only live map, no login. Auth = signed share token in the URL.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api, connectSocket, useLoad, Map, H2, P, Logo, Loading, ErrorText, Badge, Row, time, colors } from '@ridesync/shared';

export default function TrackPublic({ params }) {
  const { id, token } = params;
  const { data: trip, error } = useLoad(() => api(`/track/${id}`, { query: { token } }), [id, token]);
  const [car, setCar] = useState(null);

  useEffect(() => {
    const s = connectSocket({ shareToken: token, rideId: id });
    s.on('position', (p) => setCar({ lat: p.lat, lng: p.lng, kmAlong: p.kmAlong }));
    return () => s.disconnect();
  }, [id, token]);

  if (error) return <View style={{ padding: 24, gap: 12 }}><Logo /><ErrorText error={error} /></View>;
  if (!trip) return <Loading />;
  const pos = car || trip.position;
  const next = trip.stops.find((s) => s.km > (car?.kmAlong ?? 0) + 0.5) || trip.stops.at(-1);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgSoft }}>
      <View style={{ padding: 16, gap: 4, backgroundColor: colors.bg }}>
        <Logo />
        <Row>
          <H2 style={{ flex: 1 }}>{trip.origin} → {trip.destination}</H2>
          <Badge text={trip.status} />
        </Row>
        <P muted>{trip.status === 'active' ? `Live · next stop ${next.name}, ETA ${time(next.eta)}` : `Trip ${trip.status}`} · read-only family view</P>
      </View>
      <View style={{ flex: 1 }}>
        <Map height="100%" routes={[{ points: trip.polyline }]} markers={trip.stops.map((s) => ({ lat: s.lat, lng: s.lng, label: s.name }))} car={pos && { lat: pos.lat, lng: pos.lng }} />
      </View>
    </View>
  );
}
