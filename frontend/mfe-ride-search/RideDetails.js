import { useCallback, useState } from 'react';
import { Platform, Text, View, useWindowDimensions } from 'react-native';
import {
  api, useLoad, useSession, useSocketEvent, Map, Screen, Card, H1, H2, P, Row, Chip, Button, Timeline, Avatar, Verified, Luggage, Loading, ErrorText, Notice,
  money, day, colors,
} from '@ridesync/shared';

export default function RideDetails({ nav, params }) {
  const { socket } = useSession();
  const [pickup, setPickup] = useState(params.pickup);
  const [drop, setDrop] = useState(params.drop);
  const [luggage, setLuggage] = useState('small');
  const [booking, setBooking] = useState({ busy: false, error: null });
  const seats = params.seats || 1;
  const { data: ride, error, reload, setData } = useLoad(() => api(`/rides/${params.id}`, { query: { pickup, drop, seats } }), [params.id, pickup, drop, seats]);
  const wide = useWindowDimensions().width >= 900;

  useSocketEvent(socket, 'seats', useCallback((u) => u.rideId === Number(params.id) && setData((r) => r && { ...r, seats_left: u.seatsLeft }), [params.id, setData]));

  if (error) return <Screen><ErrorText error={error} /></Screen>;
  if (!ride) return <Loading />;

  const book = async () => {
    setBooking({ busy: true });
    try {
      await api(`/rides/${ride.id}/book`, { method: 'POST', body: { pickup, drop, seats, luggage } });
      nav.tab('rides');
    } catch (e) {
      setBooking({ error: e });
      reload();
    }
  };

  const q = ride.quote;
  const stopNames = ride.stops.map((s) => s.name);
  const map = (
    <Map
      height={wide ? 420 : 240}
      routes={[{ points: ride.route_polyline }]}
      markers={ride.stops.map((s) => ({ lat: s.lat, lng: s.lng, label: s.name, color: s.name === pickup || s.name === drop ? colors.accent : colors.primary }))}
    />
  );

  const details = (
    <View style={{ gap: 14 }}>
      <View>
        <P muted>{day(ride.depart_at)}</P>
        <H1>
          {ride.origin_name} → {ride.dest_name}
        </H1>
      </View>
      <Card>
        <Timeline
          points={ride.stops.map((s) => ({
            time: s.eta,
            name: s.name,
            sub: s.name === pickup ? 'Your pickup' : s.name === drop ? 'Your drop-off' : `${Math.round(s.km)} km`,
          }))}
        />
      </Card>
      <Card style={{ gap: 8 }}>
        <Text style={{ fontWeight: '700' }}>Pickup</Text>
        <Row style={{ flexWrap: 'wrap' }}>
          {stopNames.slice(0, -1).map((n) => <Chip key={n} label={n} active={n === pickup} onPress={() => setPickup(n)} />)}
        </Row>
        <Text style={{ fontWeight: '700' }}>Drop-off</Text>
        <Row style={{ flexWrap: 'wrap' }}>
          {stopNames.slice(1).map((n) => <Chip key={n} label={n} active={n === drop} onPress={() => setDrop(n)} />)}
        </Row>
      </Card>
      <Card style={{ gap: 10 }}>
        <Row>
          <Avatar name={ride.driver.name} size={44} />
          <View style={{ flex: 1 }}>
            <Row>
              <H2>{ride.driver.name}</H2>
              {ride.driver.verified ? <Verified /> : null}
            </Row>
            <P muted>{ride.driver.rating ? `★ ${ride.driver.rating} · ${ride.driver.reviews} reviews` : 'New driver'} · {ride.driver.vehicle}</P>
          </View>
        </Row>
        <Row style={{ flexWrap: 'wrap' }}>
          <Luggage size={ride.luggage_capacity} />
          <P muted>· 🚭 No smoking · {ride.seats_left} of {ride.seats_total} seats left</P>
        </Row>
        {ride.reviews.map((r, i) => (
          <P key={i} muted style={{ fontSize: 14 }}>
            {'★'.repeat(r.rating)} {r.text}
          </P>
        ))}
      </Card>
      <Card style={{ gap: 6 }}>
        <H2>Fair fare split</H2>
        {q ? (
          <>
            <P muted>
              {q.pickup} → {q.drop}, {q.km} km. Each road segment's fuel + tolls is split equally between everyone in the car on it, driver included.
            </P>
            <Row><P style={{ flex: 1 }}>Fuel share</P><P>{money(q.fuelShare)}</P></Row>
            <Row><P style={{ flex: 1 }}>Toll share</P><P>{money(q.tollShare)}</P></Row>
            <Row><Text style={{ flex: 1, fontWeight: '800', fontSize: 17 }}>Total for {q.seats} seat{q.seats > 1 ? 's' : ''}</Text><Text style={{ fontWeight: '800', fontSize: 17 }}>{money(q.fare)}</Text></Row>
            <P muted style={{ fontSize: 13 }}>Paid into escrow; released to the driver when you tap "Arrived safely".</P>
          </>
        ) : (
          <P muted>Pick a pickup before the drop-off to see your share.</P>
        )}
      </Card>
      <Card style={{ gap: 8 }}>
        <Text style={{ fontWeight: '700' }}>Your luggage</Text>
        <Row style={{ flexWrap: 'wrap' }}>
          {['none', 'small', 'medium', 'large'].map((l) => <Chip key={l} label={l} active={l === luggage} onPress={() => setLuggage(l)} />)}
        </Row>
      </Card>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <Screen wide={wide}>
        {wide ? (
          <Row style={{ alignItems: 'flex-start' }} gap={20}>
            <View style={{ flex: 1 }}>{details}</View>
            <View style={[{ flex: 1 }, Platform.OS === 'web' && { position: 'sticky', top: 16 }]}>{map}</View>
          </Row>
        ) : (
          <>
            {map}
            {details}
          </>
        )}
      </Screen>
      <View style={{ padding: 12, backgroundColor: colors.bg, borderTopWidth: 1, borderColor: colors.border, gap: 6 }}>
        <ErrorText error={booking.error} />
        {ride.isMine ? (
          <Notice>This is your ride — you can't book a seat on it.</Notice>
        ) : (
          <Button
            variant="accent"
            title={q ? `Book ${seats} seat${seats > 1 ? 's' : ''} · ${money(q.fare)}` : 'Book seat'}
            onPress={book}
            loading={booking.busy}
            disabled={!q || ride.seats_left < seats || ride.status !== 'scheduled'}
            style={{ alignSelf: 'center', width: '100%', maxWidth: 720 }}
          />
        )}
      </View>
    </View>
  );
}
