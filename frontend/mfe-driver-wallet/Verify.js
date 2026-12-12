// Driver verification: saved as pending -> CDC -> legacy SOAP check -> "You're verified" push.
import { useState } from 'react';
import { Text } from 'react-native';
import { api, useSession, Screen, Card, H1, P, Row, Chip, Button, Input, Notice, ErrorText, Verified, colors } from '@ridesync/shared';

export default function Verify({ nav }) {
  const { me, refreshMe } = useSession();
  const d = me.driver;
  const [f, setF] = useState({ licenseNo: '', dob: '', vehicleNo: '', vehicleModel: d?.vehicleModel || '', seatsTotal: String(d?.seatsTotal || 3), luggageCapacity: d?.luggageCapacity || 'medium' });
  const [state, setState] = useState({ busy: false, error: null, msg: null });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  const submit = async () => {
    setState({ busy: true });
    try {
      const r = await api('/drivers/verification', { method: 'POST', body: { ...f, seatsTotal: Number(f.seatsTotal) } });
      setState({ msg: r.message });
      refreshMe();
    } catch (e) {
      setState({ error: e });
    }
  };

  return (
    <Screen>
      <H1>Become a verified driver</H1>
      <P muted>We check your licence and vehicle with the transport authority. Only the last 4 characters are ever shown; the rest is encrypted.</P>
      {d?.status === 'verified' ? (
        <Card style={{ gap: 8 }}>
          <Row><Text style={{ fontWeight: '800', fontSize: 17 }}>You're verified</Text><Verified /></Row>
          <P muted>Licence {d.license} · Vehicle {d.vehicle} · {d.vehicleModel}</P>
          <Button title="Offer a ride" onPress={() => nav.tab('publish')} />
        </Card>
      ) : null}
      {d?.status === 'pending' ? <Notice>⏳ Checking with the transport authority… you'll get a notification in a few seconds.</Notice> : null}
      {d?.status === 'rejected' ? <Notice tone="danger">Verification failed: {d.rejectReason || 'please check your details'}</Notice> : null}

      {d?.status !== 'verified' ? (
        <Card style={{ gap: 12 }}>
          <Input label="Driving licence number" placeholder="KL07 2015 0012346" autoCapitalize="characters" value={f.licenseNo} onChangeText={set('licenseNo')} />
          <Input label="Date of birth" placeholder="YYYY-MM-DD" value={f.dob} onChangeText={set('dob')} />
          <Input label="Vehicle number" placeholder="KL 01 AB 1234" autoCapitalize="characters" value={f.vehicleNo} onChangeText={set('vehicleNo')} />
          <Input label="Vehicle model" placeholder="Maruti Swift Dzire" value={f.vehicleModel} onChangeText={set('vehicleModel')} />
          <Input label="Seats you can offer" keyboardType="numeric" value={f.seatsTotal} onChangeText={set('seatsTotal')} />
          <Text style={{ fontWeight: '600', color: colors.muted }}>Luggage space</Text>
          <Row>
            {['small', 'medium', 'large'].map((l) => <Chip key={l} label={l} active={f.luggageCapacity === l} onPress={() => set('luggageCapacity')(l)} />)}
          </Row>
          <P muted style={{ fontSize: 13 }}>Demo rule: licences ending in an even digit pass the authority check.</P>
          <ErrorText error={state.error} />
          {state.msg ? <Notice>{state.msg}</Notice> : null}
          <Button variant="accent" title="Submit for verification" onPress={submit} loading={state.busy} />
        </Card>
      ) : null}
    </Screen>
  );
}
