import { useCallback, useState } from 'react';
import { Modal, Platform, View, useWindowDimensions } from 'react-native';
import RazorpayCheckout from './RazorpayCheckout';
import {
  api, useLoad, useSession, useSocketEvent, Map, Screen, Card, H1, H2, P, Row, Chip, Button, Timeline, Avatar, Verified, Luggage, Loading, ErrorText, Notice, Dropdown,
  money, day, time, colors, Text } from '@ridesync/shared';

const LUGGAGE = ['none', 'small', 'medium', 'large']; // bigger than the car's luggage_capacity can't be picked

const line = (label, value) => (
  <Row key={label}><P muted style={{ flex: 1 }}>{label}</P><Text style={{ fontWeight: '600', flexShrink: 1, textAlign: 'right' }}>{value}</Text></Row>
);

/** Booking pop-up: review -> Razorpay payment -> Your rides. The BFF books the seat only after it verifies the payment. */
function Checkout({ ride, q, pickup, drop, seats, luggage, detourId, onClose, nav }) {
  const [step, setStep] = useState('review'); // review | pay
  const [order, setOrder] = useState(null); // open Razorpay checkout while set
  const [state, setState] = useState({ busy: false, error: null });
  const at = (name) => time(ride.stops.find((s) => s.name === name)?.eta);

  const pay = async () => {
    setState({ busy: true, error: null });
    try {
      const o = await api('/payments/order', { method: 'POST', body: { rideId: ride.id, pickup, drop, seats, luggage, detourId } });
      setOrder({
        key: o.keyId, order_id: o.orderId, amount: o.amount, currency: o.currency, name: 'RideSync',
        description: `${pickup} → ${drop}, ${seats} seat${seats > 1 ? 's' : ''}`, prefill: { name: o.name, email: o.email }, theme: { color: colors.primary },
      });
    } catch (e) {
      setState({ busy: false, error: e });
    }
  };
  // Paid: the backend verifies and books, then we go to Your rides. The pop-up stays hidden meanwhile (bringing it
  // back under Razorpay's closing window is what left the screen blank). On failure it comes back with the error.
  const onPaid = useCallback(async (r) => {
    try {
      await api('/payments/verify', { method: 'POST', body: { orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature } });
      nav.tab('rides');
    } catch (e) {
      setOrder(null);
      setState({ busy: false, error: e });
    }
  }, [nav]);
  const onDismiss = useCallback(() => (setOrder(null), setState({ busy: false, error: null })), []);
  const onError = useCallback((e) => (setOrder(null), setState({ busy: false, error: e })), []);

  return (
    <>
    {/* Hidden while Razorpay's window is open: the modal's focus trap would block typing in it. */}
    <Modal transparent animationType="fade" visible={!order} onRequestClose={state.busy ? undefined : onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(14,18,32,0.5)', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <Card style={{ width: '100%', maxWidth: 460, gap: 12, padding: 22 }}>
          {step === 'review' ? (
            <>
              <H2>Review your booking</H2>
              {line('Date', day(ride.depart_at))}
              {line('Pickup', `${pickup} · ${at(pickup)}`)}
              {line('Drop-off', `${drop} · ${at(drop)}`)}
              {line('Seats', seats)}
              {line('Luggage', luggage)}
              {line('Driver', `${ride.driver.name} · ${ride.driver.vehicle}`)}
              <Row><Text style={{ flex: 1, fontWeight: '800', fontSize: 17 }}>Total</Text><Text style={{ fontWeight: '800', fontSize: 17 }}>{money(q.fare)}</Text></Row>
              <Button title="Continue to payment" onPress={() => setStep('pay')} />
              <Button title="Back" variant="ghost" onPress={onClose} />
            </>
          ) : step === 'pay' ? (
            <>
              <H2>Payment</H2>
              <Notice>You'll pay {money(q.fare)} through Razorpay (UPI, card, netbanking or wallet). It's held until you tap "Arrived safely"; if more people share your stretch of road, the difference is refunded then.</Notice>
              <P muted style={{ fontSize: 13 }}>Test mode: no real money moves. Use UPI ID success@razorpay, or card 4111 1111 1111 1111 with any future expiry and any CVV.</P>
              <ErrorText error={state.error} />
              <Button title={state.busy ? 'Waiting for payment…' : `Pay ${money(q.fare)}`} onPress={pay} loading={state.busy} />
              <Button title="Back" variant="ghost" onPress={() => setStep('review')} disabled={state.busy} />
            </>
          ) : null}
        </Card>
      </View>
    </Modal>
    {order ? <RazorpayCheckout options={order} onSuccess={onPaid} onDismiss={onDismiss} onError={onError} /> : null}
    </>
  );
}

export default function RideDetails({ nav, params }) {
  const { socket } = useSession();
  const [pickup, setPickup] = useState(params.pickup);
  const [drop, setDrop] = useState(params.drop);
  const [luggage, setLuggage] = useState('small');
  const [openMenu, setOpenMenu] = useState(null); // 'pickup' | 'drop'
  const menu = (name) => ({ open: openMenu === name, setOpen: (o) => setOpenMenu(o ? name : null) });
  const [checkout, setCheckout] = useState(false);
  const seats = Number(params.seats) || 1; // URL params come back as strings after a refresh
  const { data: ride, error, reload, setData } = useLoad(() => api(`/rides/${params.id}`, { query: { pickup, drop, seats } }), [params.id, pickup, drop, seats]);
  const wide = useWindowDimensions().width >= 900;

  useSocketEvent(socket, 'seats', useCallback((u) => u.rideId === Number(params.id) && setData((r) => r && { ...r, seats_left: u.seatsLeft }), [params.id, setData]));

  if (error) return <Screen><ErrorText error={error} /></Screen>;
  if (!ride) return <Loading />;

  // Paying for an accepted detour (from its notification): the detour fee is added; the server re-checks it.
  const detourId = Number(params.detourId) || undefined;
  const detourFee = Number(params.detourFee) || 0;
  const q = ride.quote && { ...ride.quote, fare: ride.quote.fare + detourFee };
  // Pickup: any stop but the last. Drop-off: only stops after the pickup (moving the pickup past it picks the next stop).
  const opt = (s) => [s.name, `${s.name} · ${time(s.eta)}`];
  const pi = ride.stops.findIndex((s) => s.name === pickup);
  const choosePickup = (n) => {
    const i = ride.stops.findIndex((s) => s.name === n);
    setPickup(n);
    if (ride.stops.findIndex((s) => s.name === drop) <= i) setDrop(ride.stops[i + 1].name);
  };
  const map = (
    <Map
      height={wide ? 420 : 240}
      routes={[{ points: ride.route_polyline }]}
      markers={ride.stops.map((s) => ({ lat: s.lat, lng: s.lng, label: s.name, color: s.name === pickup || s.name === drop ? colors.road : colors.primary }))}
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
      <Card style={{ gap: 10 }}>
        <Row style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <Dropdown always label="Pickup" options={ride.stops.slice(0, -1).map(opt)} value={pickup} onChange={choosePickup} {...menu('pickup')} />
          <Dropdown always label="Drop-off" options={ride.stops.slice(pi + 1 || 1).map(opt)} value={drop} onChange={setDrop} {...menu('drop')} />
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
          <P muted>· No smoking · {ride.seats_left} of {ride.seats_total} seats left</P>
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
            {detourFee ? <Row><P style={{ flex: 1 }}>Detour fee (pickup at {pickup})</P><P>{money(detourFee)}</P></Row> : null}
            <Row><Text style={{ flex: 1, fontWeight: '800', fontSize: 17 }}>Total for {q.seats} seat{q.seats > 1 ? 's' : ''}</Text><Text style={{ fontWeight: '800', fontSize: 17 }}>{money(q.fare)}</Text></Row>
            <P muted style={{ fontSize: 13 }}>Paid into escrow; released to the driver when you tap "Arrived safely".</P>
          </>
        ) : (
          <P muted>Pick a pickup before the drop-off to see your share.</P>
        )}
      </Card>
      <Card style={{ gap: 8 }}>
        <Text style={{ fontWeight: '600' }}>Your luggage</Text>
        <Row style={{ flexWrap: 'wrap' }}>
          {LUGGAGE.map((l, i) => <Chip key={l} label={l} active={l === luggage} disabled={i > LUGGAGE.indexOf(ride.luggage_capacity)} onPress={() => setLuggage(l)} />)}
        </Row>
        {ride.luggage_capacity !== 'large' ? <P muted>This car has room for up to {ride.luggage_capacity} bags.</P> : null}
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
        {ride.isMine ? (
          <Notice>This is your ride, so you can't book a seat on it.</Notice>
        ) : (
          <Button
            variant="accent"
            title={q ? `Book ${seats} seat${seats > 1 ? 's' : ''} · ${money(q.fare)}` : 'Book seat'}
            onPress={() => setCheckout(true)}
            disabled={!q || ride.seats_left < seats || ride.status !== 'scheduled'}
            style={{ alignSelf: 'center', width: '100%', maxWidth: 720 }}
          />
        )}
      </View>
      {checkout ? <Checkout {...{ ride, q, pickup, drop, seats, luggage, detourId, nav }} onClose={() => (setCheckout(false), reload())} /> : null}
    </View>
  );
}
