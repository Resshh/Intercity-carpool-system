import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { api, useLoad, useSession, useSocketEvent, Screen, H2, P, Row, Badge, Button, TripCard, Loading, ErrorText, Notice, Text, day, colors } from '@ridesync/shared';

const LUGGAGE_RANK = { small: 1, medium: 2, large: 3 };
// Price dropdown. 'All' keeps the default order: earliest departure first.
const PRICE = [['time', 'All'], ['priceDesc', 'High to low'], ['priceAsc', 'Low to high']];
const LUGGAGE = [['any', 'All'], ['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']];
const RATING = [[0, 'All'], [4, '4★ & up'], [3, '3★ & up']];
const BY = {
  time: (a, b) => new Date(a.pickup.time) - new Date(b.pickup.time),
  priceAsc: (a, b) => a.pricePerSeat - b.pricePerSeat,
  priceDesc: (a, b) => b.pricePerSeat - a.pricePerSeat,
};

/** Outlined button that opens a list of options. Shows just the label until something other than 'All' is picked. */
function Dropdown({ label, options, value, onChange, open, setOpen }) {
  const on = value !== options[0][0];
  const current = options.find(([k]) => k === value)[1];
  return (
    <View>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ hovered }) => ({
          flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1,
          borderColor: on ? colors.primary : '#D9DCE3', backgroundColor: on ? colors.accentSoft : hovered ? colors.field : colors.bg,
        })}
      >
        <Text style={{ fontSize: 14, fontWeight: '500', color: on ? colors.primary : colors.ink }}>{on ? `${label}: ${current}` : label}</Text>
        {/* Chevron drawn from two borders; flips when open. */}
        <View style={{ width: 7, height: 7, borderRightWidth: 1.5, borderBottomWidth: 1.5, borderColor: on ? colors.primary : colors.ink, transform: [{ translateY: open ? 2 : -2 }, { rotate: open ? '-135deg' : '45deg' }] }} />
      </Pressable>
      {open ? (
        <View accessibilityRole="menu" style={{ marginTop: 4, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden' }}>
          {options.map(([k, text]) => (
            <Pressable
              key={k}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: value === k }}
              onPress={() => (onChange(k), setOpen(false))}
              style={({ hovered, pressed }) => ({ paddingVertical: 10, paddingHorizontal: 14, backgroundColor: hovered || pressed ? colors.field : colors.bg })}
            >
              <Text style={{ fontSize: 14, fontWeight: value === k ? '600' : '400' }}>{text}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export default function Results({ nav, params }) {
  const { socket } = useSession();
  const { data, error, loading, setData } = useLoad(
    () => api('/rides/search', { query: params, withHeaders: true }).then(({ data: rides, headers }) => ({ rides, cache: headers.get('X-Cache'), ms: headers.get('X-Search-Ms') })),
    [params.from, params.to, params.date, params.seats],
  );
  const [sort, setSort] = useState('time');
  const [luggage, setLuggage] = useState('any');
  const [minRating, setMinRating] = useState(0);
  const [openMenu, setOpenMenu] = useState(null); // 'price' | 'luggage' | 'rating'
  const menu = (name) => ({ open: openMenu === name, setOpen: (o) => setOpenMenu(o ? name : null) });

  // Live seat counts (CDC on rides.seats_left -> Socket.io)
  useSocketEvent(
    socket,
    'seats',
    useCallback((u) => setData((d) => d && { ...d, rides: d.rides.map((r) => (r.id === u.rideId ? { ...r, seatsLeft: u.seatsLeft } : r)) }), [setData]),
  );

  let rides = data?.rides || [];
  // Luggage: cars with room for at least the chosen bag size. Every driver in search is already verified.
  if (luggage !== 'any') rides = rides.filter((r) => LUGGAGE_RANK[r.luggageCapacity] >= LUGGAGE_RANK[luggage]);
  if (minRating) rides = rides.filter((r) => r.driver.rating >= minRating);
  rides = [...rides].sort(BY[sort]);

  return (
    <Screen>
      <H2>
        {params.from} → {params.to}
      </H2>
      <Row style={{ flexWrap: 'wrap' }}>
        <P muted>{params.date ? day(params.date) : 'Any day'} · {params.seats} passenger{params.seats > 1 ? 's' : ''}</P>
        {data ? <Badge text={`${data.cache === 'HIT' ? 'From cache' : 'Fresh search'} · ${data.ms} ms`} color={data.cache === 'HIT' ? colors.success : colors.muted} bg={colors.bgSoft} /> : null}
      </Row>
      <Row style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <Dropdown label="Price" options={PRICE} value={sort} onChange={setSort} {...menu('price')} />
        <Dropdown label="Luggage" options={LUGGAGE} value={luggage} onChange={setLuggage} {...menu('luggage')} />
        <Dropdown label="Rating" options={RATING} value={minRating} onChange={setMinRating} {...menu('rating')} />
      </Row>
      {loading && !data ? <Loading /> : null}
      <ErrorText error={error} />
      {data?.rides.length && !rides.length ? (
        <Notice>No rides match these filters. <Text style={{ fontWeight: '600', textDecorationLine: 'underline' }} onPress={() => (setLuggage('any'), setMinRating(0))} accessibilityRole="button">Clear filters</Text></Notice>
      ) : null}
      {data && !data.rides.length ? (
        <>
          <Notice tone="warn">No direct rides for this trip yet. Our AI assistant can look for two rides that connect at a town on the way.</Notice>
          <Button title="Find connecting rides" onPress={() => nav.go('assistant', { prompt: `Find me a ride from ${params.from} to ${params.to}${params.date ? ` on ${params.date}` : ''}` })} />
        </>
      ) : null}
      {rides.map((r) => (
        <TripCard key={r.id} ride={r} onPress={() => nav.go('ride', { id: r.id, pickup: r.pickup.name, drop: r.drop.name, seats: params.seats })} />
      ))}
    </Screen>
  );
}
