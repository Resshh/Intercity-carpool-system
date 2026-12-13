// Session context the shell provides to every MFE: user, socket, navigation.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { BFF_URL } from './api';

export const SessionContext = createContext(null);

/** { me, refreshMe, socket, logout, nav } */
export const useSession = () => useContext(SessionContext);

export const connectSocket = (auth) => io(BFF_URL, { auth, transports: ['websocket'] });

/** Subscribe to a socket event for the life of the component. */
export function useSocketEvent(socket, event, handler) {
  useEffect(() => {
    if (!socket) return;
    socket.on(event, handler);
    return () => socket.off(event, handler);
  }, [socket, event, handler]);
}

/** Load data from the BFF: { data, error, loading, reload, setData }. */
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const reload = useCallback(() => {
    setState((s) => ({ ...s, loading: true }));
    return fn().then(
      (data) => setState({ data, error: null, loading: false }),
      (error) => setState((s) => ({ ...s, error, loading: false })),
    );
  }, deps);
  useEffect(() => {
    reload();
  }, [reload]);
  // setData takes a value or an updater (prev => next), like React's setState. Live socket updates use the updater.
  const setData = useCallback((v) => setState((s) => ({ ...s, data: typeof v === 'function' ? v(s.data) : v })), []);
  return { ...state, reload, setData };
}
