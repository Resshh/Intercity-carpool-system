// Admin control room: live SOS / route-deviation alerts, users (block / unverify), Grafana link.
import { useCallback, useState } from 'react';
import { Linking, Text } from 'react-native';
import { api, useLoad, useSession, useSocketEvent, Screen, Card, H1, H2, P, Row, Chip, Button, Badge, Loading, ErrorText, Notice, GRAFANA_URL, time, day, colors } from '@ridesync/shared';

function Alerts() {
  const { socket } = useSession();
  const { data, error, setData, reload } = useLoad(() => api('/admin/alerts'), []);
  useSocketEvent(socket, 'alert', useCallback((a) => a.type !== 'ARRIVED' && setData((d) => [a, ...(d || [])]), [setData]));
  const ack = (a) => api(`/admin/alerts/${a._id}/ack`, { method: 'POST' }).then(reload, (e) => alert(e.message));
  const open = (data || []).filter((a) => !a.acknowledged);

  return (
    <>
      <Row>
        <H2 style={{ flex: 1 }}>Live alerts</H2>
        <Badge text={`${open.length} open`} color={open.length ? colors.danger : colors.success} bg={open.length ? colors.dangerSoft : colors.primarySoft} />
      </Row>
      <ErrorText error={error} />
      {!data ? <Loading /> : null}
      {data?.length === 0 ? <Notice>All quiet. SOS and route-deviation alerts appear here instantly.</Notice> : null}
      {data?.map((a, i) => (
        <Card key={a._id || i} style={{ gap: 6, borderLeftWidth: 5, borderLeftColor: a.acknowledged ? colors.border : a.type === 'SOS' ? colors.danger : colors.accent }}>
          <Row>
            <Text style={{ flex: 1, fontWeight: '800', fontSize: 16 }}>{a.type === 'SOS' ? '🚨 SOS' : '⚠️ Route deviation'} · ride #{a.rideId}</Text>
            <P muted style={{ fontSize: 13 }}>{day(a.ts)} {time(a.ts)}</P>
          </Row>
          <P muted>
            {a.userName ? `${a.userName} · ` : ''}
            {a.distanceOffRouteKm != null ? `${Number(a.distanceOffRouteKm).toFixed(1)} km off route · ` : ''}
            {a.lat != null ? `${Number(a.lat).toFixed(4)}, ${Number(a.lng).toFixed(4)}` : 'no location'}
          </P>
          {a.acknowledged ? <Badge text="acknowledged" color={colors.muted} bg={colors.bgSoft} /> : a._id ? <Button small title="Acknowledge" onPress={() => ack(a)} style={{ alignSelf: 'flex-start' }} /> : null}
        </Card>
      ))}
    </>
  );
}

function Users() {
  const { data, error, reload } = useLoad(() => api('/admin/users'), []);
  const act = (u, what) => api(`/admin/users/${u.id}/${what}`, { method: 'POST' }).then(reload, (e) => alert(e.message));
  return (
    <>
      <H2>Users</H2>
      <ErrorText error={error} />
      {data?.map((u) => (
        <Card key={u.id} style={{ gap: 6 }}>
          <Row style={{ flexWrap: 'wrap' }}>
            <Text style={{ fontWeight: '800', fontSize: 16 }}>{u.name}</Text>
            {u.is_admin ? <Badge text="admin" /> : null}
            {u.driver_status ? <Badge text={`driver: ${u.driver_status}`} color={u.driver_status === 'verified' ? colors.primary : colors.text} bg={u.driver_status === 'verified' ? colors.primarySoft : colors.accentSoft} /> : null}
            {u.is_blocked ? <Badge text="blocked" color={colors.danger} bg={colors.dangerSoft} /> : null}
          </Row>
          <P muted style={{ fontSize: 14 }}>{u.email} · {u.rides_offered} rides offered · {u.bookings_made} bookings</P>
          {!u.is_admin ? (
            <Row style={{ flexWrap: 'wrap' }}>
              <Button small variant={u.is_blocked ? 'ghost' : 'danger'} title={u.is_blocked ? 'Unblock' : 'Block'} onPress={() => act(u, u.is_blocked ? 'unblock' : 'block')} />
              {u.driver_status === 'verified' ? <Button small variant="ghost" title="Unverify driver" onPress={() => act(u, 'unverify')} /> : null}
            </Row>
          ) : null}
        </Card>
      ))}
    </>
  );
}

export default function Admin() {
  const [tab, setTab] = useState('alerts');
  return (
    <Screen>
      <H1>Safety control room</H1>
      <Row style={{ flexWrap: 'wrap' }}>
        <Chip label="🚨 Alerts" active={tab === 'alerts'} onPress={() => setTab('alerts')} />
        <Chip label="👥 Users" active={tab === 'users'} onPress={() => setTab('users')} />
        <Chip label="📊 Grafana dashboard ↗" onPress={() => Linking.openURL(GRAFANA_URL)} />
      </Row>
      {tab === 'alerts' ? <Alerts /> : <Users />}
    </Screen>
  );
}
