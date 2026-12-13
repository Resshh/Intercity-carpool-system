// AI trip assistant: Gemini with function calling on the BFF. Tool results render as real trip cards.
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { api, useLoad, Card, Row, Button, Input, TripCard, Notice, Badge, Loading, money, time, colors, Text } from '@ridesync/shared';

const EXAMPLES = ['Find a ride from Thiruvananthapuram to Pathanamthitta tomorrow', 'Any way to get from Thiruvananthapuram to Pathanamthitta via a connection?', 'Can the Kochi ride pick me up at Lulu Mall Kochi?'];

function Connection({ c }) {
  return (
    <Card style={{ gap: 6, borderLeftWidth: 3, borderLeftColor: colors.primary }}>
      <Row>
        <Text style={{ flex: 1, fontWeight: '800' }}>2 rides · change at {c.transferAt}</Text>
        <Text style={{ fontWeight: '800', fontSize: 17 }}>{money(c.totalFare)}</Text>
      </Row>
      {c.legs.map((l, i) => (
        <Text key={i} style={{ color: colors.text }}>
          {i + 1}. {time(l.departs)} {l.from} → {time(l.arrives)} {l.to} · {l.driver} ({l.vehicle}) · {money(l.fare)}
        </Text>
      ))}
      <Text style={{ color: colors.muted }}>Wait at {c.transferAt}: {c.waitMinutes} min · arrive {time(c.arriveAt)}</Text>
    </Card>
  );
}

function ToolResult({ r, nav }) {
  if (r.error) return null;
  if (r.rides) return r.rides.map((ride) => <TripCard key={ride.id} ride={ride} onPress={() => nav.go('ride', { id: ride.id, pickup: ride.pickup.name, drop: ride.drop.name })} />);
  if (r.connections) return r.connections.map((c, i) => <Connection key={i} c={c} />);
  // Assistant prepared a booking: payment happens on the ride page (review -> Razorpay), never in the chat.
  if (r.checkout)
    return (
      <Card style={{ gap: 8, borderLeftWidth: 3, borderLeftColor: colors.primary }}>
        <Text style={{ fontWeight: '600' }}>{r.checkout.pickup} → {r.checkout.drop} · {r.checkout.seats} seat{r.checkout.seats > 1 ? 's' : ''}</Text>
        <Text style={{ color: colors.muted, fontSize: 14 }}>Not booked yet. The seat is reserved once you pay.</Text>
        <Button title={`Review & pay ${money(r.checkout.fare)}`} onPress={() => nav.go('ride', { id: r.checkout.rideId, pickup: r.checkout.pickup, drop: r.checkout.drop, seats: r.checkout.seats })} style={{ alignSelf: 'flex-start' }} />
      </Card>
    );
  if (r.booked) return <Notice>Booked {r.booked.pickup} → {r.booked.drop} · {money(r.booked.fare)} ({r.booked.payment})</Notice>;
  if (r.quote) return <Notice tone="warn">Detour to {r.quote.pickup}: +{r.quote.extraKm} km, +{r.quote.extraMinutes} min, +{money(r.quote.extraFareRupees)}</Notice>;
  if (r.detour) return <Notice>Detour request sent. Driver's agent: {r.detour.driverAgent?.note || r.detour.status}</Notice>;
  return null;
}

export default function Assistant({ nav, params }) {
  const status = useLoad(() => api('/ai/status'), []).data;
  const [msgs, setMsgs] = useState([{ from: 'ai', text: "Tell me where you're going. I search real rides, find connections through a middle town, and can ask a driver for a small detour to your pickup." }]);
  const [convo, setConvo] = useState();
  const [text, setText] = useState(params?.prompt || '');
  const [busy, setBusy] = useState(false);
  const scroll = useRef(null);
  useEffect(() => {
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  }, [msgs]);

  const send = async (message = text) => {
    if (!message.trim() || busy) return;
    setText('');
    setMsgs((m) => [...m, { from: 'me', text: message }]);
    setBusy(true);
    try {
      const r = await api('/ai/chat', { method: 'POST', body: { conversationId: convo, message } });
      setConvo(r.conversationId);
      setMsgs((m) => [...m, { from: 'ai', text: r.reply, results: r.results }]);
    } catch (e) {
      setMsgs((m) => [...m, { from: 'ai', text: e.message, error: true }]);
    }
    setBusy(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgSoft }}>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, gap: 10, maxWidth: 720, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        {status && !status.enabled ? <Notice tone="warn">AI is switched off on this server (no GEMINI_API_KEY). Search and booking still work.</Notice> : null}
        {msgs.map((m, i) => (
          <View key={i} style={{ alignItems: m.from === 'me' ? 'flex-end' : 'flex-start', gap: 8 }}>
            <View
              style={{
                maxWidth: '85%', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, borderWidth: m.from === 'me' ? 0 : 1, borderColor: colors.border,
                backgroundColor: m.from === 'me' ? colors.primary : m.error ? colors.dangerSoft : colors.bg,
                borderBottomRightRadius: m.from === 'me' ? 4 : 14, borderBottomLeftRadius: m.from === 'me' ? 14 : 4,
              }}
            >
              <Text style={{ color: m.from === 'me' ? '#fff' : colors.text, fontSize: 15, lineHeight: 21 }}>{m.text}</Text>
            </View>
            {m.results?.length ? (
              <View style={{ width: '100%', gap: 8 }}>
                <Row style={{ flexWrap: 'wrap' }}>
                  {m.results.map((r, j) => <Badge key={j} text={r.tool} color={colors.muted} bg={colors.bgSoft} />)}
                </Row>
                {m.results.map((r, j) => <ToolResult key={j} r={r} nav={nav} />)}
              </View>
            ) : null}
          </View>
        ))}
        {busy ? <Loading /> : null}
        {msgs.length === 1 ? (
          <View style={{ gap: 6, marginTop: 8 }}>
            <Text style={{ color: colors.muted, fontSize: 14 }}>Try asking</Text>
            {EXAMPLES.map((e) => (
              <Pressable key={e} onPress={() => send(e)} accessibilityRole="button" style={({ hovered, pressed }) => ({ paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: hovered || pressed ? colors.primary : colors.border, backgroundColor: colors.bg })}>
                <Text style={{ fontSize: 15 }}>{e}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
      <View style={{ backgroundColor: colors.bg, borderTopWidth: 1, borderColor: colors.border }}>
      <Row style={{ padding: 12, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={{ flex: 1 }}>
          <Input placeholder='Ask anything… say "yes" to confirm a booking' value={text} onChangeText={setText} onSubmitEditing={() => send()} returnKeyType="send" />
        </View>
        <Button title="Send" onPress={() => send()} disabled={!text.trim()} loading={busy} />
      </Row>
      </View>
    </View>
  );
}
