// Live trip: map with the moving car, next stop + ETA, share link, SOS, arrived-safely, review.
import { useCallback, useEffect, useState } from 'react';
import { Platform, Share, Text, View } from 'react-native';
import { api, useLoad, useSession, useSocketEvent, Map, Card, Row, Button, Input, P, H2, Notice, Loading, ErrorText, Badge, WEB_URL, money, time, colors, shadow } from '@ridesync/shared';

export default function LiveTrip({ params }) {
  const { me, socket } = useSession();
  const rideId = Number(params.id);
  const { data: trip, error, reload, setData } = useLoad(() => api(`/rides/${rideId}/live`), [rideId]);
  const [pos, setPos] = useState(null); // { lat, lng, kmAlong, offRouteKm }
  const [banner, setBanner] = useState(null);
  const [msg, setMsg] = useState(null);
  const [review, setReview] = useState({ rating: 5, text: '', sent: false });

  useEffect(() => {
    socket?.emit('ride:join', rideId);
    return () => socket?.emit('ride:leave', rideId);
  }, [socket, rideId]);
  useSocketEvent(socket, 'position', useCallback((p) => p.rideId === rideId && setPos(p), [rideId]));
  useSocketEvent(socket, 'ride-update', useCallback((u) => u.rideId === rideId && setData((t) => t && { ...t, status: u.status }), [rideId, setData]));
  useSocketEvent(
    socket,
    'alert',
    useCallback((a) => a.rideId === rideId && setBanner(a.type === 'SOS' ? `🚨 SOS raised by ${a.userName || 'a passenger'}` : `⚠️ Car is ${a.distanceOffRouteKm?.toFixed?.(1) ?? ''} km off the planned route — safety team alerted`), [rideId]),
  );

  if (error) return <View style={{ padding: 16 }}><ErrorText error={error} /></View>;
  if (!trip) return <Loading />;

  const isDriver = trip.driverId === me.id;
  const mine = trip.bookings?.find((b) => b.passenger_id === me.id);
  const car = pos || trip.position;
  const kmAlong = pos?.kmAlong ?? 0;
  const next = trip.stops.find((s) => s.km > kmAlong + 0.5) || trip.stops.at(-1);

  const act = async (fn, ok) => {
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg(ok);
      reload();
    } catch (e) {
      setMsg(e.message);
    }
  };
  const share = () =>
    act(async () => {
      const { path } = await api(`/rides/${rideId}/share`, { method: 'POST' });
      const url = WEB_URL + path;
      if (Platform.OS === 'web') {
        await navigator.clipboard?.writeText(url).catch(() => {});
        setMsg(`Link copied: ${url}`);
      } else await Share.share({ message: `Track my RideSync trip live: ${url}` });
    });

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgSoft }}>
      <View style={{ flex: 1 }}>
        <Map
          height="100%"
          routes={[{ points: trip.polyline }]}
          markers={trip.stops.map((s) => ({ lat: s.lat, lng: s.lng, label: s.name, color: mine && (s.name === mine.pickup_stop || s.name === mine.drop_stop) ? colors.accent : colors.primary }))}
          car={car && { lat: car.lat, lng: car.lng }}
        />
        {banner ? (
          <View style={{ position: 'absolute', top: 12, left: 12, right: 12, backgroundColor: colors.danger, padding: 12, borderRadius: 12, ...shadow }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{banner}</Text>
          </View>
        ) : null}
      </View>

      <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, gap: 10, borderWidth: 2, borderBottomWidth: 0, borderColor: colors.ink, ...shadow, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <Row>
          <H2 style={{ flex: 1 }}>{trip.origin} → {trip.destination}</H2>
          <Badge text={trip.status} color={trip.status === 'active' ? colors.success : colors.muted} bg={colors.bgSoft} />
        </Row>
        {trip.status === 'active' ? (
          <P>
            Next stop <Text style={{ fontWeight: '800' }}>{next.name}</Text> · ETA {time(next.eta)}
            {pos?.offRouteKm > 2 ? <Text style={{ color: colors.danger }}> · off route {pos.offRouteKm.toFixed(1)} km</Text> : null}
          </P>
        ) : (
          <P muted>{trip.status === 'scheduled' ? `Departs ${time(trip.stops[0].eta)}` : `Trip ${trip.status}`}</P>
        )}
        {mine ? <P muted>Your seat: {mine.pickup_stop} → {mine.drop_stop} · {money(mine.fare)} · {mine.status}</P> : null}

        {isDriver ? (
          <>
            <P muted>{trip.bookings.length} passenger booking(s): {trip.bookings.map((b) => `${b.name} (${b.pickup_stop}→${b.drop_stop})`).join(', ') || 'none yet'}</P>
            {trip.status === 'scheduled' ? <Button title="Start trip" onPress={() => act(() => api(`/rides/${rideId}/start`, { method: 'POST' }), 'Trip started. Passengers notified.')} /> : null}
            {trip.status === 'active' ? (
              <>
                <Notice>Demo GPS: run <Text style={{ fontWeight: '700' }}>npm run sim -- --ride {rideId}</Text> (add --offroute for a deviation alert)</Notice>
                <Button title="Complete trip" onPress={() => act(() => api(`/rides/${rideId}/complete`, { method: 'POST' }), 'Trip completed. Payments released.')} />
              </>
            ) : null}
          </>
        ) : null}

        <Row style={{ flexWrap: 'wrap' }}>
          <Button small variant="ghost" title="📤 Share trip" onPress={share} />
          {mine && mine.status !== 'dropped' && trip.status !== 'completed' ? (
            <>
              <Button small variant="danger" title="🚨 SOS" onPress={() => act(() => api(`/bookings/${mine.id}/sos`, { method: 'POST', body: car ? { lat: car.lat, lng: car.lng } : {} }), 'SOS sent. Our safety team has been alerted.')} />
              <Button small variant="accent" title="✅ Arrived safely" onPress={() => act(() => api(`/bookings/${mine.id}/arrived`, { method: 'POST' }), 'Glad you made it! Payment released to your driver.')} />
            </>
          ) : null}
        </Row>

        {mine?.status === 'dropped' && !review.sent ? (
          <Card style={{ gap: 8, padding: 12 }}>
            <Text style={{ fontWeight: '700' }}>Rate your driver</Text>
            <Row>
              {[1, 2, 3, 4, 5].map((n) => (
                <Text key={n} onPress={() => setReview({ ...review, rating: n })} style={{ fontSize: 30, color: n <= review.rating ? colors.accent : colors.border }} accessibilityRole="button" accessibilityLabel={`${n} stars`}>
                  ★
                </Text>
              ))}
            </Row>
            <Input placeholder="Say something nice (optional)" value={review.text} onChangeText={(t) => setReview({ ...review, text: t })} />
            <Button
              small
              title="Send review"
              onPress={() => act(() => api(`/bookings/${mine.id}/review`, { method: 'POST', body: { rating: review.rating, text: review.text } }).then(() => setReview({ ...review, sent: true })), 'Thanks for your review!')}
            />
          </Card>
        ) : null}
        {msg ? <Notice>{msg}</Notice> : null}
      </View>
    </View>
  );
}
