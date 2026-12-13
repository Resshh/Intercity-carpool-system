// Profile: who you are, what your trips added up to, your payments, and the driver section.
import { View } from 'react-native';
import { api, useLoad, useSession, Screen, Card, Button, Avatar, Verified, Badge, H2, P, Row, Loading, money, day, colors, Text } from '@ridesync/shared';

const n = Number; // NUMERIC columns arrive as strings

const Stat = ({ value, label }) => (
  <Card style={{ flexGrow: 1, flexBasis: 140, gap: 2, padding: 16 }}>
    <Text style={{ fontSize: 24, fontWeight: '700' }}>{value}</Text>
    <P muted style={{ fontSize: 13 }}>{label}</P>
  </Card>
);

/** What happened to a Razorpay payment, in plain words. */
function paymentText(b) {
  const refunded = n(b.refunded_amount);
  if (b.payment_status === 'refunded') return `Refunded ${money(refunded || b.paid_amount)}`;
  return refunded >= 1 ? `Paid · ${money(refunded)} refunded` : 'Paid';
}

export default function Profile() {
  const { me, logout, nav } = useSession();
  const { data: bookings } = useLoad(() => api('/me/bookings'), []);
  const d = me.driver;

  const done = (bookings || []).filter((b) => b.status === 'dropped');
  const km = done.reduce((t, b) => t + n(b.drop_km) - n(b.pickup_km), 0);
  // Driving the same stretch alone: fuel for those km plus that stretch's share of the tolls.
  const saved = done.reduce((t, b) => {
    const kmB = n(b.drop_km) - n(b.pickup_km);
    const alone = kmB * (n(b.fuel_cost_per_km) + n(b.toll_total) / n(b.distance_km));
    return t + Math.max(0, alone - n(b.fare));
  }, 0);
  const upcoming = (bookings || []).filter((b) => ['booked', 'picked_up'].includes(b.status)).length;
  const payments = (bookings || []).filter((b) => b.paid_amount != null);

  return (
    <Screen>
      <Card style={{ gap: 10 }}>
        <Row gap={12}>
          <Avatar name={me.name} size={56} />
          <View style={{ flex: 1 }}>
            <Row style={{ flexWrap: 'wrap' }}>
              <H2>{me.name}</H2>
              {/* Role badge: everyone is a passenger until verified to drive. */}
              {d?.status === 'verified' ? <><Badge text="Driver" /><Verified /></> : d ? <Badge text={`Driver · verification ${d.status}`} color={colors.muted} bg={colors.bgSoft} /> : <Badge text="Passenger" />}
              {me.isAdmin ? <Badge text="Admin" /> : null}
            </Row>
            <P muted>{me.email}{me.rating ? ` · ★ ${me.rating} (${me.reviews} reviews)` : ''}</P>
          </View>
        </Row>
        {d ? (
          <Row style={{ flexWrap: 'wrap', paddingTop: 10, borderTopWidth: 1, borderColor: colors.border }}>
            <P muted style={{ flex: 1, minWidth: 200 }}>{d.vehicleModel} · licence {d.license} · vehicle {d.vehicle}</P>
            {d.status === 'verified' ? <Button small title="Driver wallet" onPress={() => nav.go('wallet')} /> : null}
            <Button small variant="ghost" title="Verification details" onPress={() => nav.go('verify')} />
          </Row>
        ) : null}
      </Card>

      {!bookings ? <Loading /> : (
        <Row style={{ flexWrap: 'wrap', alignItems: 'stretch' }} gap={12}>
          <Stat value={done.length} label={done.length === 1 ? 'Trip taken' : 'Trips taken'} />
          <Stat value={upcoming} label="Upcoming" />
          <Stat value={`${Math.round(km)} km`} label="Shared on the road" />
          <Stat value={money(saved)} label="Saved vs driving alone" />
        </Row>
      )}

      <Card style={{ gap: 10 }}>
        <H2 style={{ fontSize: 20 }}>Payments</H2>
        {bookings && !payments.length ? <P muted>No payments yet. Seats you pay for through Razorpay show up here.</P> : null}
        {payments.map((b) => (
          <Row key={b.id} style={{ alignItems: 'flex-start', paddingTop: 10, borderTopWidth: 1, borderColor: colors.border }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: '600' }}>{b.pickup_stop} → {b.drop_stop}</Text>
              <P muted style={{ fontSize: 13 }}>{day(b.depart_at)} · {paymentText(b)}</P>
            </View>
            <Text style={{ fontWeight: '700' }}>{money(b.paid_amount)}</Text>
          </Row>
        ))}
      </Card>

      <Button variant="ghost" title="Log out" onPress={logout} />
    </Screen>
  );
}
