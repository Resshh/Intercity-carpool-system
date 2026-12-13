// Inbox: live notifications, including detour negotiation votes and driver decisions.
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { api, useLoad, useSession, useSocketEvent, Screen, Card, Row, Button, P, Notice, Loading, ErrorText, day, time, colors, Text } from '@ridesync/shared';

function DetourActions({ n }) {
  const [res, setRes] = useState(null);
  const decide = (decision) => {
    const path = n.data.needsVote ? 'vote' : 'driver-decision';
    api(`/ai/detours/${n.data.detourId}/${path}`, { method: 'POST', body: { decision } }).then(
      (d) => setRes(`Detour ${d.status}`),
      (e) => setRes(e.message),
    );
  };
  if (res) return <Notice>{res}</Notice>;
  return (
    <Row>
      <Button small title="Accept" onPress={() => decide('accepted')} />
      <Button small variant="ghost" title="Decline" onPress={() => decide('rejected')} />
    </Row>
  );
}

// Type label + colour for each notification (no icon library).
const KIND = {
  booking: ['Booking', colors.primary], payment: ['Payment', colors.success], trip: ['Trip', colors.plumDeep], pickup: ['Pickup', colors.plumDeep],
  detour: ['Detour', colors.plumDeep], verification: ['Verification', colors.primary], wallet: ['Wallet', colors.success],
};

/** "Today", "Yesterday", or "Mon, 14 Dec". */
function dayLabel(ts) {
  const d = new Date(ts), start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86400000);
  return diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : day(ts);
}

export default function Inbox() {
  const { socket, nav } = useSession();
  const { data, error, setData } = useLoad(() => api('/me/notifications'), []);
  // Mark read only after the list loaded, so this visit still shows what was new.
  const loaded = !!data;
  useEffect(() => {
    if (loaded) api('/me/notifications/read', { method: 'POST' }).catch(() => {});
  }, [loaded]);
  useSocketEvent(socket, 'notification', useCallback((n) => setData((d) => [n, ...(d || [])]), [setData]));

  const groups = [];
  for (const n of data || []) {
    const label = dayLabel(n.ts);
    if (groups.at(-1)?.label !== label) groups.push({ label, items: [] });
    groups.at(-1).items.push(n);
  }

  return (
    <Screen>
      <ErrorText error={error} />
      {!data ? <Loading /> : null}
      {data?.length === 0 ? (
        <Card style={{ alignItems: 'center', gap: 6, paddingVertical: 32 }}>
          <Text style={{ fontWeight: '600', fontSize: 17 }}>You're all caught up</Text>
          <P muted style={{ textAlign: 'center' }}>Bookings, payments, refunds and trip reminders show up here as they happen.</P>
        </Card>
      ) : null}
      {groups.map((g) => (
        <View key={g.label} style={{ gap: 10 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 6 }}>{g.label}</Text>
          {g.items.map((n, i) => {
            const [kind, tint] = KIND[n.type] || ['Update', colors.muted];
            return (
              <Card key={n._id || i} style={{ gap: 6, borderLeftWidth: 4, borderLeftColor: n.read ? colors.border : colors.primary, backgroundColor: n.read ? colors.bg : colors.accentSoft }}>
                <Row>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: tint, textTransform: 'uppercase', letterSpacing: 0.4 }}>{kind}</Text>
                  <View style={{ flex: 1 }} />
                  <P muted style={{ fontSize: 12 }}>{time(n.ts)}</P>
                </Row>
                <Text style={{ fontWeight: n.read ? '600' : '700', fontSize: 15 }}>{n.title}</Text>
                <P>{n.body}</P>
                {n.data?.needsVote || n.data?.needsDecision ? <DetourActions n={n} /> : null}
                {n.data?.needsPayment ? (
                  <Button small title={`Pay to confirm seat`} onPress={() => nav.go('ride', { id: n.data.rideId, pickup: n.data.pickup, drop: n.data.drop, seats: n.data.seats, detourId: n.data.detourId, detourFee: n.data.detourFee })} style={{ alignSelf: 'flex-start' }} />
                ) : null}
                {n.data?.rideId ? <Button small variant="ghost" title="Open trip" onPress={() => nav.go('live', { id: n.data.rideId })} style={{ alignSelf: 'flex-start' }} /> : null}
              </Card>
            );
          })}
        </View>
      ))}
    </Screen>
  );
}
