import { useState } from 'react';
import { View } from 'react-native';
import { api, Screen, Card, Button, Input, H1, P, Notice, ErrorText, Text, colors } from '@ridesync/shared';

function AuthForm({ mode, setMode, notice, onLogin }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [state, setState] = useState({ busy: false, error: null });
  const signup = mode === 'signup';

  const submit = async () => {
    setState({ busy: true, error: null });
    try {
      const body = signup ? { name: name.trim(), email: email.trim(), password } : { email: email.trim(), password };
      const r = await api(signup ? '/auth/signup' : '/auth/login', { method: 'POST', body });
      await onLogin(r.token);
    } catch (e) {
      setState({ busy: false, error: e });
    }
  };
  const ready = email.includes('@') && password.length >= (signup ? 8 : 1) && (!signup || name.trim().length >= 2);

  return (
    <Screen style={{ paddingTop: 48, maxWidth: 440 }}>
      <View style={{ gap: 6 }}>
        <H1>{signup ? 'Create your account' : 'Log in to RideSync'}</H1>
        <P muted>{signup ? 'Book seats as a rider. Get verified later to offer rides.' : 'Use the email and password you signed up with.'}</P>
      </View>
      {notice ? <Notice>{notice}</Notice> : null}
      <Card style={{ gap: 14, padding: 20 }}>
        {signup ? <Input label="Full name" placeholder="Anjali Nair" value={name} onChangeText={setName} autoComplete="name" /> : null}
        <Input label="Email" placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={email} onChangeText={setEmail} />
        <Input
          label={signup ? 'Password (at least 8 characters)' : 'Password'}
          secureTextEntry
          autoCapitalize="none"
          autoComplete={signup ? 'new-password' : 'current-password'}
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={() => ready && submit()}
        />
        <ErrorText error={state.error} />
        <Button title={signup ? 'Create account' : 'Log in'} onPress={submit} loading={state.busy} disabled={!ready} />
      </Card>
      <Text style={{ textAlign: 'center', color: colors.muted, fontSize: 15 }}>
        {signup ? 'Already have an account? ' : 'New to RideSync? '}
        <Text style={{ color: colors.primary, fontWeight: '600', textDecorationLine: 'underline' }} onPress={() => setMode(signup ? 'login' : 'signup')} accessibilityRole="link">
          {signup ? 'Log in' : 'Create an account'}
        </Text>
      </Text>
    </Screen>
  );
}

/** Login / sign-up form. The shell shows it in place of any protected page while signed out. */
export default function Login({ initialMode = 'login', notice, onLogin }) {
  const [mode, setMode] = useState(initialMode);
  return <AuthForm key={mode} mode={mode} setMode={setMode} notice={notice} onLogin={onLogin} />;
}
