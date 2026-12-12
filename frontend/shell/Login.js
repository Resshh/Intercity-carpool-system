import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, useLoad, Screen, Card, Button, Input, Logo, P, H2, Notice, ErrorText, Badge, Row, TAGLINE, colors } from '@ridesync/shared';

export default function Login({ onLogin }) {
  const demo = useLoad(() => api('/auth/demo-users'), []);
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [name, setName] = useState('');
  const [hint, setHint] = useState(null);
  const [state, setState] = useState({ busy: false, error: null });

  const run = async (fn) => {
    setState({ busy: true, error: null });
    try {
      await fn();
    } catch (e) {
      setState({ busy: false, error: e });
    }
  };
  const requestOtp = () =>
    run(async () => {
      const r = await api('/auth/request-otp', { method: 'POST', body: { phone } });
      setHint(r.hint || 'OTP sent');
      setState({ busy: false });
    });
  const verify = (p = phone, code = otp) =>
    run(async () => {
      const r = await api('/auth/verify-otp', { method: 'POST', body: { phone: p, otp: code, ...(name.trim() && { name: name.trim() }) } });
      await onLogin(r.token);
    });
  const quick = (u) =>
    run(async () => {
      await api('/auth/request-otp', { method: 'POST', body: { phone: u.phone } });
      const r = await api('/auth/verify-otp', { method: 'POST', body: { phone: u.phone, otp: '123456' } });
      await onLogin(r.token);
    });

  return (
    <Screen style={{ paddingTop: 40, maxWidth: 480 }}>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Logo size={40} />
        <Text style={{ fontSize: 18, color: colors.muted, fontWeight: '600' }}>{TAGLINE}</Text>
      </View>
      <Card style={{ gap: 12 }}>
        <H2>Log in or sign up</H2>
        <Input label="Mobile number" placeholder="9847000001" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
        {hint ? (
          <>
            <Notice>{hint}</Notice>
            <Input label="OTP" placeholder="6-digit code" keyboardType="number-pad" value={otp} onChangeText={setOtp} />
            <Input label="Your name (only if you're new)" placeholder="e.g. Anjali Nair" value={name} onChangeText={setName} />
            <Button variant="accent" title="Verify & continue" onPress={() => verify()} loading={state.busy} disabled={otp.length < 6} />
          </>
        ) : (
          <Button title="Send OTP" onPress={requestOtp} loading={state.busy} disabled={phone.length < 10} />
        )}
        <ErrorText error={state.error} />
      </Card>
      {demo.data?.length ? (
        <Card style={{ gap: 8 }}>
          <H2>Demo accounts</H2>
          <P muted style={{ fontSize: 14 }}>One tap logs in with the mock OTP 123456.</P>
          {demo.data.map((u) => (
            <Button
              key={u.id}
              small
              variant="ghost"
              onPress={() => quick(u)}
              title={`${u.name} · ${u.is_admin ? 'admin' : u.driver_status === 'verified' ? 'verified driver' : u.driver_status ? `driver (${u.driver_status})` : 'passenger'}`}
            />
          ))}
        </Card>
      ) : null}
      {demo.error ? <Row><Badge text="Server offline?" color={colors.danger} bg={colors.dangerSoft} /><ErrorText error={demo.error} /></Row> : null}
    </Screen>
  );
}
