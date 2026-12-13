// RideSync shell: auth, route guards, navigation and tab bar. Composes the MFE packages at build time.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { useFonts, SchibstedGrotesk_400Regular, SchibstedGrotesk_500Medium, SchibstedGrotesk_600SemiBold, SchibstedGrotesk_700Bold } from '@expo-google-fonts/schibsted-grotesk';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { api, connectSocket, setToken, setUnauthorizedHandler, tokenStore, SessionContext, Loading, Logo, Text, colors } from '@ridesync/shared';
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
  inbox: { component: Inbox, title: 'Notifications' },
  profile: { component: Profile, title: 'Profile' },
};
const TABS = [
  ['search', 'Find a ride'],
  ['publish', 'Offer a ride'],
  ['rides', 'Your rides'],
  ['assistant', 'AI assistant'],
  ['inbox', 'Notifications'], // a bell in the wide navbar
  ['profile', 'Profile'],
];

if (Platform.OS === 'web') document.title = 'RideSync';

/** Public family tracking link on web: /track/:id?token=... (no login). */
function publicTrack() {
  if (Platform.OS !== 'web') return null;
  const m = window.location.pathname.match(/^\/track\/(\d+)/);
  const token = new URLSearchParams(window.location.search).get('token');
  return m && token ? { id: m[1], token } : null;
}

const HOME = { name: 'search', params: {} };
const AUTH = { login: 'Log in', signup: 'Sign up' };
const PUBLIC = new Set(['search', 'results', ...Object.keys(AUTH)]);
const ROOTS = new Set([...TABS.map(([n]) => n), 'admin', ...Object.keys(AUTH)]);
const GUEST_TABS = [['search', 'Find a ride'], ['assistant', 'AI assistant'], ['login', 'Log in'], ['signup', 'Sign up']];
const SHORT = { assistant: 'Assistant', inbox: 'Alerts' }; // phone bottom bar: six tabs share the width

/** Bell drawn from views (no icon library), with the unread count as a red dot. */
const Bell = ({ unread }) => (
  <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'flex-end' }}>
    <View style={{ width: 14, height: 13, borderWidth: 2, borderBottomWidth: 0, borderColor: '#fff', borderTopLeftRadius: 7, borderTopRightRadius: 7 }} />
    <View style={{ width: 20, height: 2, borderRadius: 1, backgroundColor: '#fff' }} />
    <View style={{ width: 5, height: 3, marginTop: 1, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: '#fff' }} />
    {unread ? (
      <View style={{ position: 'absolute', top: -6, right: -9, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>{unread > 9 ? '9+' : unread}</Text>
      </View>
    ) : null}
  </View>
);
const web = Platform.OS === 'web';

// Web: each page is a browser history entry, so the browser back/forward arrows work and a refresh keeps the page.
// ponytail: params go into the URL as strings; fine for ids and town names, revisit if a screen passes objects.
const urlOf = ({ name, params }) => (name === 'search' && !Object.keys(params).length ? '/' : `/${name}${Object.keys(params).length ? `?${new URLSearchParams(params)}` : ''}`);
function stackFromUrl() {
  if (!web) return [HOME];
  if (window.history.state?.stack) return window.history.state.stack;
  const name = window.location.pathname.slice(1);
  if (!SCREENS[name] && !AUTH[name]) return [HOME];
  const entry = { name, params: Object.fromEntries(new URLSearchParams(window.location.search)) };
  return ROOTS.has(entry.name) ? [entry] : [HOME, entry];
}

/** Route guards: signed-out users get the login form on protected pages (then land on that page),
 *  signed-in users skip login/sign-up, unverified users go to verification, non-admins never see admin. */
function resolve(entry, me) {
  if (AUTH[entry.name]) return me ? SCREENS.search : { auth: entry.name, title: AUTH[entry.name] };
  const def = SCREENS[entry.name] || SCREENS.search;
  if (!me && !PUBLIC.has(entry.name)) return { auth: 'login', title: 'Log in', notice: `Log in to open ${def.title}.` };
  if (def.guard === 'verifiedDriver' && me.driver?.status !== 'verified') return SCREENS.verify;
  if (def.guard === 'admin' && !me.isAdmin) return SCREENS.search;
  return def;
}

function Shell() {
  const [track] = useState(publicTrack);
  const [me, setMe] = useState(undefined); // undefined = loading, null = logged out
  const meRef = useRef(me);
  meRef.current = me;
  const [token, setTok] = useState(null);
  const [socket, setSocket] = useState(null);
  const [stack, setStack] = useState(stackFromUrl);
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const [toast, setToast] = useState(null);
  const [unread, setUnread] = useState(0);
  const wide = useWindowDimensions().width >= 760;

  const show = useCallback((next, replace = false) => {
    setStack(next);
    if (web) window.history[replace ? 'replaceState' : 'pushState']({ stack: next }, '', urlOf(next.at(-1)));
  }, []);
  const nav = useMemo(
    () => ({
      go: (name, params = {}) => show([...stackRef.current, { name, params }]),
      back: () => (web ? window.history.back() : setStack((s) => (s.length > 1 ? s.slice(0, -1) : s))),
      tab: (name, params = {}) => show([{ name, params }]),
    }),
    [show],
  );

  // Browser back/forward: restore the stack saved with that history entry, except pages that would only
  // show the login form (login/sign-up, or a protected page while signed out): those land on home instead.
  useEffect(() => {
    if (!web || track) return;
    window.history.replaceState({ stack: stackRef.current }, '', urlOf(stackRef.current.at(-1)));
    const onPop = (e) => {
      const next = e.state?.stack || [HOME];
      const { name } = next.at(-1);
      if (AUTH[name] || (!meRef.current && !PUBLIC.has(name))) show([HOME], true);
      else setStack(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [track, show]);

  const refreshMe = useCallback(() => api('/me').then(setMe), []);
  const logout = useCallback(async () => {
    await tokenStore.clear();
    setToken(null);
    setTok(null);
    setMe(null);
    show([HOME]);
  }, [show]);
  // Logging in keeps you on the page that asked for it; from the plain login/sign-up page you go home.
  const login = useCallback(
    async (t) => {
      await tokenStore.set(t);
      setToken(t);
      setTok(t);
      await refreshMe();
      if (AUTH[stackRef.current.at(-1).name]) show([HOME], true);
    },
    [refreshMe, show],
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

  const top = stack.at(-1);
  // On a page that is showing the login/sign-up form, hide the Log in / Sign up links (the form switches between them).
  const tabs = !me ? (resolve(top, me).auth ? GUEST_TABS.slice(0, 1) : GUEST_TABS) : me.isAdmin ? [...TABS, ['admin', 'Safety']] : TABS;
  const session = { me, refreshMe, socket, logout, nav };

  return (
    <SessionContext.Provider value={session}>
      <View style={{ flex: 1, backgroundColor: colors.bgSoft }}>
        <View style={{ height: 64, backgroundColor: colors.primary }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 20, width: '100%', maxWidth: 1120, alignSelf: 'center' }}>
            {stack.length > 1 ? (
              <>
                <Pressable onPress={nav.back} accessibilityRole="button" accessibilityLabel="Back" style={({ hovered }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: hovered ? 'rgba(255,255,255,0.12)' : 'transparent' })}>
                  <Text style={{ fontSize: 20, color: '#fff' }}>←</Text>
                </Pressable>
                <Text style={{ fontSize: 17, fontWeight: '600', color: '#fff', flexShrink: 1 }} numberOfLines={1}>{resolve(top, me).title}</Text>
              </>
            ) : (
              <Pressable onPress={() => nav.tab('search')} accessibilityRole="link" accessibilityLabel="RideSync home">
                <Logo size={26} light />
              </Pressable>
            )}
            <View style={{ flex: 1 }} />
            {wide
              ? tabs.map(([name, label]) => {
                  const active = stack[0].name === name;
                  const open = () => (name === 'inbox' && setUnread(0), nav.tab(name));
                  return (
                    <Pressable
                      key={name}
                      onPress={open}
                      accessibilityRole="tab"
                      accessibilityLabel={name === 'inbox' ? `Notifications${unread ? `, ${unread} unread` : ''}` : undefined}
                      accessibilityState={{ selected: active }}
                      style={({ hovered }) => ({ minHeight: 40, paddingHorizontal: name === 'inbox' ? 11 : 14, borderRadius: 999, justifyContent: 'center', backgroundColor: active || hovered ? 'rgba(255,255,255,0.14)' : 'transparent' })}
                    >
                      {name === 'inbox' ? (
                        <Bell unread={unread} />
                      ) : (
                        <Text style={{ fontSize: 15, fontWeight: active ? '600' : '500', color: '#fff' }}>{label}</Text>
                      )}
                    </Pressable>
                  );
                })
              : null}
          </View>
        </View>

        {stack.map((entry, i) => {
          const def = resolve(entry, me);
          const C = def.component;
          return (
            <View key={`${i}-${entry.name}`} style={{ flex: 1, display: i === stack.length - 1 ? 'flex' : 'none' }}>
              {def.auth ? <Login initialMode={def.auth} notice={def.notice} onLogin={login} /> : <C nav={nav} params={entry.params || {}} />}
            </View>
          );
        })}

        {!wide ? (
          <View style={{ flexDirection: 'row', backgroundColor: colors.bg, borderTopWidth: 1, borderColor: colors.border }} accessibilityRole="tablist">
            {tabs.map(([name, label]) => {
              const active = stack[0].name === name;
              return (
                <Pressable
                  key={name}
                  onPress={() => (name === 'inbox' && setUnread(0), nav.tab(name))}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 56, paddingHorizontal: 2 }}
                >
                  <View style={{ position: 'absolute', top: 0, left: 10, right: 10, height: 2, backgroundColor: active ? colors.primary : 'transparent' }} />
                  <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: active ? '600' : '500', color: active ? colors.primary : colors.muted }}>
                    {SHORT[name] || label}
                  </Text>
                  {name === 'inbox' && unread ? <View style={{ position: 'absolute', top: 10, right: '22%', minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '600' }}>{unread}</Text></View> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {toast ? (
          <Pressable
            onPress={() => (setToast(null), setUnread(0), nav.tab('inbox'))}
            accessibilityRole="alert"
            style={{ position: 'absolute', top: 72, left: 12, right: 12, maxWidth: 520, alignSelf: 'center', backgroundColor: colors.ink, borderRadius: 12, padding: 14, gap: 2 }}
          >
            <Text style={{ color: '#fff', fontWeight: '600' }}>{toast.title}</Text>
            <Text style={{ color: '#C9D3CD' }}>{toast.body}</Text>
          </Pressable>
        ) : null}
      </View>
    </SessionContext.Provider>
  );
}

export default function App() {
  const [fontsReady, fontError] = useFonts({ SchibstedGrotesk_400Regular, SchibstedGrotesk_500Medium, SchibstedGrotesk_600SemiBold, SchibstedGrotesk_700Bold });
  if (!fontsReady && !fontError) return null;
  return (
    <SafeAreaProvider>
      {/* Blue behind the status bar (matches the top bar), white behind the phone's home indicator. */}
      <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.primary }}>
        <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
          <StatusBar style="light" />
          <Shell />
        </SafeAreaView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
