// BFF client: one place for the base URL, the JWT and error handling.
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

// Web: same host as the page. Expo Go: the dev machine's LAN IP that Metro is served from.
const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
const host = Platform.OS === 'web' ? window.location.hostname : devHost || 'localhost';
export const BFF_URL = process.env.EXPO_PUBLIC_BFF_URL || `http://${host}:4000`;
export const WEB_URL = Platform.OS === 'web' ? window.location.origin : `http://${host}:8081`; // for share links
export const GRAFANA_URL = process.env.EXPO_PUBLIC_GRAFANA_URL || `http://${host}:3001/d/ridesync-live`;

const KEY = 'ridesync.token';
export const tokenStore =
  Platform.OS === 'web'
    ? { get: async () => localStorage.getItem(KEY), set: async (t) => localStorage.setItem(KEY, t), clear: async () => localStorage.removeItem(KEY) }
    : { get: () => SecureStore.getItemAsync(KEY), set: (t) => SecureStore.setItemAsync(KEY, t), clear: () => SecureStore.deleteItemAsync(KEY) };

let token = null;
let onUnauthorized = () => {};
export const setToken = (t) => (token = t);
export const setUnauthorizedHandler = (fn) => (onUnauthorized = fn);

const qs = (query) => {
  const parts = Object.entries(query || {})
    .filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return parts.length ? `?${parts.join('&')}` : '';
};

/** Call the BFF. Returns the JSON body; with `withHeaders` returns { data, headers }. */
export async function api(path, { method = 'GET', body, query, withHeaders } = {}) {
  let res;
  try {
    res = await fetch(BFF_URL + path + qs(query), {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error(`Can't reach the RideSync server at ${BFF_URL}`);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) onUnauthorized(); // expired/invalid session -> back to Login
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return withHeaders ? { data, headers: res.headers } : data;
}
