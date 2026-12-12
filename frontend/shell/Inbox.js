// Inbox: live notifications, including detour negotiation votes and driver decisions.
import { useCallback, useEffect, useState } from 'react';
import { Text } from 'react-native';
import { api, useLoad, useSession, useSocketEvent, Screen, Card, Row, Button, P, Notice, Loading, ErrorText, day, time, colors } from '@ridesync/shared';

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

export default function Inbox() {
  const { socket, nav } = useSession();
  const { data, error, setData } = useLoad(() => api('/me/notifications'), []);
  useEffect(() => {
    api('/me/notifications/read', { method: 'POST' }).catch(() => {});
  }, []);
  useSocketEvent(socket, 'notification', useCallback((n) => setData((d) => [n, ...(d || [])]), [setData]));

  return (
    <Screen>
      <ErrorText error={error} />
      {!data ? <Loading /> : null}
      {data?.length === 0 ? <Notice>Nothing yet. Booking updates, verification results and pickup alerts show up here live.</Notice> : null}
      {data?.map((n, i) => (
        <Card key={n._id || i} style={{ gap: 6, borderLeftWidth: 4, borderLeftColor: n.read ? colors.border : colors.accent }}>
          <Row>
            <Text style={{ flex: 1, fontWeight: '800', fontSize: 15 }}>{n.title}</Text>
            <P muted style={{ fontSize: 12 }}>{day(n.ts)} {time(n.ts)}</P>
          </Row>
          <P>{n.body}</P>
          {n.data?.needsVote || n.data?.needsDecision ? <DetourActions n={n} /> : null}
          {n.data?.rideId ? <Button small variant="ghost" title="Open trip" onPress={() => nav.go('live', { id: n.data.rideId })} style={{ alignSelf: 'flex-start' }} /> : null}
        </Card>
      ))}
    </Screen>
  );
}
