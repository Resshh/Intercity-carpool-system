// Logged-out experience: landing page (hero, search bar, features) with Log in / Sign up in the navbar.
// Searching while logged out asks for login first, then opens the results.
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api, useLoad, Screen, Card, Button, Input, Logo, H1, P, Notice, ErrorText, TAGLINE, colors } from '@ridesync/shared';
import { Hero, SearchBar, Features } from '@ridesync/mfe-ride-search';

function AuthForm({ mode, setMode, pending, onLogin }) {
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
      await onLogin(r.token, pending);
    } catch (e) {
      setState({ busy: false, error: e });
    }
  };
  const ready = email.includes('@') && password.length >= (signup ? 8 : 1) && (!signup || name.trim().length >= 2);

  return (
    <Screen style={{ paddingTop: 32, maxWidth: 480 }}>
      <View style={{ gap: 4 }}>
        <H1>{signup ? 'Create your account' : 'Welcome back'}</H1>
        <P muted>{TAGLINE}</P>
      </View>
      {pending ? <Notice>Log in to see rides from {pending.from} to {pending.to}.</Notice> : null}
      <Card style={{ gap: 12 }}>
        {signup ? <Input label="Full name" placeholder="e.g. Anjali Nair" value={name} onChangeText={setName} autoComplete="name" /> : null}
        <Input label="Email" placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={email} onChangeText={setEmail} />
        <Input
          label={signup ? 'Password (8+ characters)' : 'Password'}
          placeholder="••••••••"
          secureTextEntry
          autoCapitalize="none"
          autoComplete={signup ? 'new-password' : 'current-password'}
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={() => ready && submit()}
        />
        <ErrorText error={state.error} />
        <Button variant="accent" title={signup ? 'Sign up' : 'Log in'} onPress={submit} loading={state.busy} disabled={!ready} />
      </Card>
      <Text style={{ textAlign: 'center', color: colors.muted }}>
        {signup ? 'Already have an account? ' : 'New to RideSync? '}
        <Text style={{ color: colors.primary, fontWeight: '700' }} onPress={() => setMode(signup ? 'login' : 'signup')} accessibilityRole="link">
          {signup ? 'Log in' : 'Sign up'}
        </Text>
      </Text>
    </Screen>
  );
}

function NavButton({ label, active, onPress, filled }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => ({
        minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', opacity: pressed ? 0.85 : 1,
        backgroundColor: filled ? colors.primary : 'transparent',
        borderWidth: 2, borderColor: active ? colors.accent : filled ? colors.primary : 'transparent',
      })}
    >
      <Text style={{ fontWeight: '700', fontSize: 15, color: filled ? '#fff' : colors.primary }}>{label}</Text>
    </Pressable>
  );
}

export default function Login({ onLogin }) {
  const towns = useLoad(() => api('/towns'), []).data || [];
  const [view, setView] = useState('home'); // 'home' | 'login' | 'signup'
  const [pending, setPending] = useState(null); // search to run after login

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgSoft }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, height: 64, backgroundColor: colors.bg, borderBottomWidth: 1, borderColor: colors.border }}>
        <Pressable style={{ flex: 1 }} onPress={() => (setView('home'), setPending(null))} accessibilityRole="link" accessibilityLabel="RideSync home">
          <Logo size={26} />
        </Pressable>
        <NavButton label="Log in" active={view === 'login'} onPress={() => setView('login')} />
        <NavButton label="Sign up" active={view === 'signup'} onPress={() => setView('signup')} filled />
      </View>

      {view === 'home' ? (
        <Screen wide style={{ gap: 28, paddingTop: 28 }}>
          <Hero />
          <SearchBar towns={towns} onSearch={(q) => (setPending(q), setView('login'))} />
          <View style={{ height: 1, backgroundColor: colors.border }} />
          <Features />
        </Screen>
      ) : (
        <AuthForm key={view} mode={view} setMode={setView} pending={pending} onLogin={onLogin} />
      )}
    </View>
  );
}
