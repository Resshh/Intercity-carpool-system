// RideSync shell: auth, route guards, navigation and tab bar. Composes the MFE packages at build time.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { api, connectSocket, setToken, setUnauthorizedHandler, tokenStore, SessionContext, Loading, Logo, colors, shadow, shadowSm } from '@ridesync/shared';
import * as rideSearch from '@ridesync/mfe-ride-search';
import * as tripTracker from '@ridesync/mfe-trip-tracker';
import * as driverWallet from '@ridesync/mfe-driver-wallet';
import * as adminMfe from '@ridesync/mfe-admin';
import Login from './Login';
import Inbox from './Inbox';
import Profile from './Profile';

const SCREENS = {
  ...rideSearch.screens,
  ...tripTracker.screens,
  ...driverWallet.screens,
  ...adminMfe.screens,
  inbox: { component: Inbox, title: 'Inbox' },
  profile: { component: Profile, title: 'Profile' },
};
const TABS = [
  ['search', '🔍', 'Search'],
  ['publish', '➕', 'Publish'],
  ['rides', '🚗', 'Your rides'],
  ['inbox', '🔔', 'Inbox'],
  ['profile', '👤', 'Profile'],
];

if (Platform.OS === 'web') document.title = 'RideSync — Share the Ride. Split the Cost.';

/** Public family tracking link on web: /track/:id?token=... (no login). */
function publicTrack() {
  if (Platform.OS !== 'web') return null;
  const m = window.location.pathname.match(/^\/track\/(\d+)/);
  const token = new URLSearchParams(window.location.search).get('token');
  return m && token ? { id: m[1], token } : null;
}

/** Route guards: unverified users go to verification, non-admins never see admin. */
function resolve(entry, me) {
  const def = SCREENS[entry.name] || SCREENS.search;
  if (def.guard === 'verifiedDriver' && me.driver?.status !== 'verified') return SCREENS.verify;
  if (def.guard === 'admin' && !me.isAdmin) return SCREENS.search;
  return def;
}

function Shell() {
  const [track] = useState(publicTrack);
  const [me, setMe] = useState(undefined); // undefined = loading, null = logged out
  const [token, setTok] = useState(null);
  const [socket, setSocket] = useState(null);
  const [stack, setStack] = useState([{ name: 'search', params: {} }]);
  const [toast, setToast] = useState(null);
  const [unread, setUnread] = useState(0);
  const wide = useWindowDimensions().width >= 760;

  const refreshMe = useCallback(() => api('/me').then(setMe), []);
  const logout = useCallback(async () => {
    await tokenStore.clear();
    setToken(null);
    setTok(null);
    setMe(null);
    setStack([{ name: 'search', params: {} }]);
  }, []);
  const login = useCallback(
    async (t, pendingSearch) => {
      await tokenStore.set(t);
      setToken(t);
      setTok(t);
      await refreshMe();
      // Searched before logging in? Go straight to those results.
      setStack([{ name: 'search', params: {} }, ...(pendingSearch ? [{ name: 'results', params: pendingSearch }] : [])]);
    },
    [refreshMe],
  );

  // Restore the session; any 401 from the BFF logs out.
  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (track) return;
    tokenStore.get().then((t) => {
      if (!t) return setMe(null);
      setToken(t);
      setTok(t);
      refreshMe().catch(logout);
    });
  }, [track, logout, refreshMe]);

  // One authenticated socket per session; notifications show as a toast.
  useEffect(() => {
    if (!token || !me?.id) return;
    const s = connectSocket({ token });
    s.on('notification', (n) => {
      setToast(n);
      setUnread((u) => u + 1);
      if (n.type === 'verification') refreshMe();
    });
    setSocket(s);
    api('/me/notifications').then((list) => setUnread(list.filter((n) => !n.read).length), () => {});
    return () => s.disconnect();
  }, [token, me?.id, refreshMe]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const nav = useMemo(
    () => ({
      go: (name, params = {}) => setStack((s) => [...s, { name, params }]),
      back: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)),
      tab: (name) => setStack([{ name, params: {} }]),
    }),
    [],
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length < 2) return false;
      nav.back();
      return true;
    });
    return () => sub.remove();
  }, [stack.length, nav]);

  if (track) return <tripTracker.TrackPublic params={track} />;
  if (me === undefined) return <Loading />;
  if (me === null) return <Login onLogin={login} />;

  const top = stack.at(-1);
  const tabs = me.isAdmin ? [...TABS, ['admin', '🛡️', 'Admin']] : TABS;
  const session = { me, refreshMe, socket, logout, nav };

  return (
    <SessionContext.Provider value={session}>
      <View style={{ flex: 1, backgroundColor: colors.bgSoft }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 64, backgroundColor: colors.bg, borderBottomWidth: 2, borderColor: colors.ink }}>
          {stack.length > 1 ? (
            <>
              <Pressable onPress={nav.back} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 18, fontWeight: '900', color: colors.ink }}>←</Text>
              </Pressable>
              <Text style={{ fontSize: 18, fontWeight: '900', color: colors.ink }} numberOfLines={1}>{resolve(top, me).title}</Text>
            </>
          ) : (
            <Logo size={26} />
          )}
          <View style={{ flex: 1 }} />
          {wide
            ? tabs.map(([name, icon, label]) => {
                const active = stack[0].name === name;
                const cta = name === 'publish';
                return (
                  <Pressable
                    key={name}
                    onPress={() => (name === 'inbox' && setUnread(0), nav.tab(name))}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    style={{
                      minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', borderWidth: 1.5,
                      borderColor: active || cta ? colors.ink : 'transparent',
                      backgroundColor: cta ? colors.primary : active ? colors.accent : 'transparent',
                      ...(cta && shadowSm),
                    }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '800', color: cta ? '#fff' : colors.ink }}>
                      {icon} {cta ? 'Post a ride' : label}
                      {name === 'inbox' && unread ? <Text style={{ color: colors.danger }}> {unread}</Text> : null}
                    </Text>
                  </Pressable>
                );
              })
            : null}
        </View>

        {stack.map((entry, i) => {
          const def = resolve(entry, me);
          const C = def.component;
          return (
            <View key={`${i}-${entry.name}`} style={{ flex: 1, display: i === stack.length - 1 ? 'flex' : 'none' }}>
              <C nav={nav} params={entry.params || {}} />
            </View>
          );
        })}

        {!wide ? (
          <View style={{ flexDirection: 'row', backgroundColor: colors.bg, borderTopWidth: 2, borderColor: colors.ink, paddingHorizontal: 4 }} accessibilityRole="tablist">
            {tabs.map(([name, icon, label]) => {
              const active = stack[0].name === name;
              return (
                <Pressable
                  key={name}
                  onPress={() => (name === 'inbox' && setUnread(0), nav.tab(name))}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={{ flex: 1, alignItems: 'center', paddingVertical: 6, minHeight: 56 }}
                >
                  <View style={{ paddingHorizontal: 14, paddingVertical: 2, borderRadius: 14, borderWidth: 1.5, borderColor: active ? colors.ink : 'transparent', backgroundColor: active ? colors.accent : 'transparent' }}>
                    <Text style={{ fontSize: 18 }}>
                      {icon}
                      {name === 'inbox' && unread ? <Text style={{ fontSize: 12, color: colors.danger, fontWeight: '900' }}> {unread}</Text> : null}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12, fontWeight: active ? '900' : '600', color: active ? colors.ink : colors.muted }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {toast ? (
          <Pressable
            onPress={() => (setToast(null), setUnread(0), nav.tab('inbox'))}
            style={{ position: 'absolute', top: 64, left: 12, right: 12, maxWidth: 560, alignSelf: 'center', backgroundColor: colors.ink, borderRadius: 16, padding: 14, borderWidth: 2, borderColor: colors.accent, ...shadow }}
          >
            <Text style={{ color: '#fff', fontWeight: '800' }}>{toast.title}</Text>
            <Text style={{ color: '#E2E8F0' }}>{toast.body}</Text>
          </Pressable>
        ) : null}
      </View>
    </SessionContext.Provider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgSoft }}>
        <StatusBar style="dark" />
        <Shell />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
