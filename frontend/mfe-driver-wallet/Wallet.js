// Driver wallet: escrow held vs released (live via CDC), and detour-negotiator preferences.
import { useCallback, useState } from 'react';
import { Switch, Text } from 'react-native';
import { api, useLoad, useSession, useSocketEvent, Screen, Card, H1, H2, P, Row, Button, Input, Loading, ErrorText, Notice, Badge, money, day, colors } from '@ridesync/shared';

function Preferences() {
  const { me, refreshMe } = useSession();
  const p = me.driver.preferences;
  const [f, setF] = useState({ maxDetourMinutes: String(p.maxDetourMinutes ?? 15), minRatePerKm: String(p.minRatePerKm ?? 8), autoAcceptDetours: Boolean(p.autoAcceptDetours) });
  const [msg, setMsg] = useState(null);
  const save = () =>
    api('/drivers/preferences', { method: 'PATCH', body: { maxDetourMinutes: Number(f.maxDetourMinutes), minRatePerKm: Number(f.minRatePerKm), autoAcceptDetours: f.autoAcceptDetours } }).then(
      () => (setMsg('Saved. Your detour agent will use these rules.'), refreshMe()),
      (e) => setMsg(e.message),
    );
  return (
    <Card style={{ gap: 12 }}>
      <H2>🤖 Detour agent rules</H2>
      <P muted>When a passenger asks for a pickup off your route, your AI agent checks these rules first.</P>
      <Input label="Max extra minutes" keyboardType="numeric" value={f.maxDetourMinutes} onChangeText={(v) => setF({ ...f, maxDetourMinutes: v })} />
      <Input label="Minimum ₹ per extra km" keyboardType="numeric" value={f.minRatePerKm} onChangeText={(v) => setF({ ...f, minRatePerKm: v })} />
      <Row>
        <Text style={{ flex: 1, fontSize: 16 }}>Auto-accept detours that fit my rules</Text>
        <Switch value={f.autoAcceptDetours} onValueChange={(v) => setF({ ...f, autoAcceptDetours: v })} trackColor={{ true: colors.primary }} />
      </Row>
      <Button small title="Save rules" onPress={save} />
      {msg ? <Notice>{msg}</Notice> : null}
    </Card>
  );
}

export default function Wallet() {
  const { socket } = useSession();
  const { data, error, reload } = useLoad(() => api('/me/wallet'), []);
  useSocketEvent(socket, 'wallet-changed', useCallback(() => reload(), [reload]));

  return (
    <Screen>
      <H1>Driver wallet</H1>
      <ErrorText error={error} />
      {!data ? <Loading /> : (
        <>
          <Row gap={12}>
            <Card style={{ flex: 1 }}>
              <P muted>Released to you</P>
              <Text style={{ fontSize: 28, fontWeight: '800', color: colors.success }}>{money(data.released)}</Text>
            </Card>
            <Card style={{ flex: 1 }}>
              <P muted>Held in escrow</P>
              <Text style={{ fontSize: 28, fontWeight: '800', color: colors.text }}>{money(data.held)}</Text>
            </Card>
          </Row>
          <P muted style={{ fontSize: 13 }}>Passengers pay into escrow when they book. It's released to you when they tap "Arrived safely" (or you complete the trip).</P>
          <H2>Transactions</H2>
          {!data.transactions.length ? <Notice>No payments yet.</Notice> : null}
          {data.transactions.map((t) => (
            <Card key={t.id} style={{ gap: 4 }}>
              <Row>
                <Text style={{ flex: 1, fontWeight: '700' }}>{t.passenger}: {t.pickup_stop} → {t.drop_stop}</Text>
                <Text style={{ fontWeight: '800' }}>{money(t.amount)}</Text>
              </Row>
              <Row>
                <P muted style={{ flex: 1, fontSize: 13 }}>Ride #{t.ride_id} · {day(t.updated_at)}</P>
                <Badge text={t.status} color={t.status === 'released' ? colors.success : colors.text} bg={t.status === 'released' ? colors.primarySoft : colors.accentSoft} />
              </Row>
            </Card>
          ))}
        </>
      )}
      <Preferences />
    </Screen>
  );
}
