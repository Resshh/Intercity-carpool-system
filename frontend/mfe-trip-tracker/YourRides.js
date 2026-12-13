import { useCallback } from 'react';
import { View } from 'react-native';
import { api, useLoad, useSession, useSocketEvent, Screen, Card, H2, P, Row, Button, Badge, Loading, ErrorText, Notice, money, day, time, colors, Text } from '@ridesync/shared';

const tone = { booked: colors.primary, picked_up: colors.primary, active: colors.success, dropped: colors.success, completed: colors.success, cancelled: colors.danger, scheduled: colors.primary };
const Status = ({ s }) => <Badge text={s[0].toUpperCase() + s.slice(1).replace('_', ' ')} color={tone[s] || colors.muted} bg={colors.bgSoft} />;

export default function YourRides({ nav }) {
  const { me, socket } = useSession();
  const bookings = useLoad(() => api('/me/bookings'), []);
  const rides = useLoad(() => (me.driver ? api('/me/rides') : Promise.resolve([])), []);
  const refresh = useCallback(() => (bookings.reload(), rides.reload()), [bookings.reload, rides.reload]);
  useSocketEvent(socket, 'notification', refresh);

  const act = (path) => api(path, { method: 'POST' }).then(refresh, (e) => alert(e.message));

  return (
    <Screen>
      <H2>Your bookings</H2>
      {bookings.loading && !bookings.data ? <Loading /> : null}
      <ErrorText error={bookings.error} />
      {bookings.data?.length === 0 ? <Notice>No bookings yet. Seats you book from Find a ride show up here.</Notice> : null}
      {bookings.data?.map((b) => (
        <Card key={b.id} style={{ padding: 0, flexDirection: 'row', overflow: 'hidden', opacity: b.status === 'cancelled' ? 0.6 : 1 }}>
          <View style={{ flex: 1, padding: 16, gap: 8 }}>
            <P muted style={{ fontSize: 14 }}>{day(b.depart_at)}, departs {time(b.depart_at)}</P>
            <Text style={{ fontWeight: '600', fontSize: 18 }}>{b.pickup_stop} → {b.drop_stop}</Text>
            <P muted style={{ fontSize: 14 }}>Driver {b.driver_name.split(' ')[0]}</P>
            <Row style={{ flexWrap: 'wrap', marginTop: 4 }}>
              {b.status !== 'cancelled' ? <Button small title={b.ride_status === 'active' ? 'Track live' : 'Trip page'} onPress={() => nav.go('live', { id: b.ride_id })} /> : null}
              {b.status === 'booked' && b.ride_status === 'scheduled' ? <Button small variant="ghost" title="Cancel booking" onPress={() => act(`/bookings/${b.id}/cancel`)} /> : null}
            </Row>
          </View>
          <View style={{ width: 0, borderLeftWidth: 1, borderStyle: 'dashed', borderColor: colors.border, marginVertical: 10 }} />
          <View style={{ width: 112, padding: 16, alignItems: 'flex-end', gap: 6 }}>
            <Text style={{ fontWeight: '700', fontSize: 20 }}>{money(b.fare)}</Text>
            <P muted style={{ fontSize: 12, textAlign: 'right' }}>{b.payment_status === 'held' ? 'In escrow' : b.payment_status}</P>
            <Status s={b.status} />
          </View>
        </Card>
      ))}

      {me.driver ? (
        <>
          <H2>Rides you offer</H2>
          {rides.data?.length === 0 ? <Notice>You haven't offered a ride yet.</Notice> : null}
          {rides.data?.map((r) => (
            <Card key={r.id} style={{ gap: 8 }}>
              <Row>
                <Text style={{ flex: 1, fontWeight: '600', fontSize: 17 }}>{r.origin_name} → {r.dest_name}</Text>
                <Status s={r.status} />
              </Row>
              <P muted>{day(r.depart_at)} · {time(r.depart_at)} · {r.seats_left}/{r.seats_total} seats left · {Math.round(r.distance_km)} km</P>
              {r.passengers.map((p) => (
                <View key={p.id}>
                  <P style={{ fontSize: 14 }}>{p.name}: {p.pickup} → {p.drop} · {p.seats} seat · {money(p.fare)} · {p.status}</P>
                </View>
              ))}
              <Row style={{ flexWrap: 'wrap' }}>
                <Button small title={r.status === 'active' ? 'Live trip' : 'Trip page'} onPress={() => nav.go('live', { id: r.id })} />
                {r.status === 'scheduled' ? <Button small variant="accent" title="Start trip" onPress={() => act(`/rides/${r.id}/start`).then(() => nav.go('live', { id: r.id }))} /> : null}
                {r.status === 'scheduled' ? <Button small variant="ghost" title="Cancel ride" onPress={() => act(`/rides/${r.id}/cancel`)} /> : null}
              </Row>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
