import { Text, View } from 'react-native';
import { useSession, Screen, Card, Button, Avatar, Verified, Badge, H2, P, Row, colors } from '@ridesync/shared';

export default function Profile() {
  const { me, logout, nav } = useSession();
  const d = me.driver;
  return (
    <Screen>
      <Card style={{ gap: 10 }}>
        <Row gap={12}>
          <Avatar name={me.name} size={56} />
          <View style={{ flex: 1 }}>
            <Row>
              <H2>{me.name}</H2>
              {d?.status === 'verified' ? <Verified /> : null}
              {me.isAdmin ? <Badge text="admin" /> : null}
            </Row>
            <P muted>{me.phone}{me.rating ? ` · ★ ${me.rating} (${me.reviews})` : ''}</P>
          </View>
        </Row>
        {d ? (
          <P muted>
            Driver: {d.status} · {d.vehicleModel} · licence {d.license} · vehicle {d.vehicle}
          </P>
        ) : (
          <P muted>Not a driver yet. Anyone can book; get verified to offer rides.</P>
        )}
      </Card>
      {d?.status === 'verified' ? <Button title="💰 Driver wallet" onPress={() => nav.go('wallet')} /> : null}
      <Button variant="ghost" title={d?.status === 'verified' ? 'Driver verification details' : '🪪 Become a verified driver'} onPress={() => nav.go('verify')} />
      <Button variant="ghost" title="Log out" onPress={logout} />
      <Text style={{ color: colors.muted, textAlign: 'center', fontSize: 12 }}>RideSync demo build</Text>
    </Screen>
  );
}
