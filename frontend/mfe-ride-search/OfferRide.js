// Offer a ride: one question per screen. From -> To -> route -> AI stops -> time -> seats -> price -> publish.
import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { api, useLoad, useSession, Map, Screen, Card, H1, H2, P, Row, Chip, Button, Input, TownInput, Progress, Loading, ErrorText, Notice, Badge, money, isoDate, colors, Text } from '@ridesync/shared';

const TIMES = ['05:00', '06:00', '07:00', '08:00', '09:00', '12:00', '15:00', '18:00', '21:00'];
const NEXT_DAYS = () => Array.from({ length: 7 }, (_, i) => isoDate(Date.now() + i * 86400000));
const dayLabel = (d, i) => (i === 0 ? 'Today' : i === 1 ? 'Tomorrow'
  : new Date(`${d}T00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }));
const clock = (t) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const pickerBox = { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.field, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignSelf: 'flex-start' };
const webPicker = { border: 0, outline: 'none', background: 'transparent', fontSize: 15, fontFamily: 'SchibstedGrotesk_500Medium, system-ui', color: colors.ink, cursor: 'pointer' };
const wrap = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 };

const STEPS = ['Leaving from', 'Going to', 'Choose your route', 'Pickup & drop-off stops', 'When are you leaving?', 'Seats & luggage', 'Price per km', 'Ready to publish'];
const ROUTE_COLORS = [colors.primary, '#B7791F', '#4A6FA5'];

export default function OfferRide({ nav }) {
  const { me } = useSession();
  const towns = useLoad(() => api('/towns'), []).data || [];
  const [step, setStep] = useState(0);
  const [f, setF] = useState({
    from: '', to: '', routeIndex: 0, date: isoDate(Date.now() + 86400000), time: '08:00',
    seats: Math.min(me.driver?.seatsTotal || 3, 6), luggageCapacity: me.driver?.luggageCapacity || 'medium', fuelCostPerKm: '', tollTotal: '0',
  });
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const [routes, setRoutes] = useState(null);
  const [ai, setAi] = useState(null); // { ai, stops, candidates }
  const [chosen, setChosen] = useState([]); // middle stop names
  const [state, setState] = useState({ busy: false, error: null });

  const run = async (fn) => {
    setState({ busy: true, error: null });
    try {
      await fn();
      setState({ busy: false, error: null });
    } catch (e) {
      setState({ busy: false, error: e });
    }
  };

  // Load route alternatives when entering the route step
  useEffect(() => {
    if (step !== 2) return;
    run(async () => {
      const r = await api('/routes/options', { query: { from: f.from, to: f.to } });
      setRoutes(r.routes);
      if (!f.fuelCostPerKm) set({ fuelCostPerKm: String(r.defaultFuelCostPerKm) });
    });
  }, [step]);

  // Ask the AI stop suggester when entering the stops step
  useEffect(() => {
    if (step !== 3) return;
    setAi(null);
    run(async () => {
      const r = await api('/ai/suggest-stops', { method: 'POST', body: { from: f.from, to: f.to, routeIndex: f.routeIndex } });
      setAi(r);
      setChosen(r.stops.slice(1, -1).map((s) => s.name));
    });
  }, [step, f.routeIndex]);

  const route = routes?.[f.routeIndex];
  const seatsN = Number(f.seats) || 1;
  const fuel = Number(f.fuelCostPerKm) || 0, toll = Number(f.tollTotal) || 0;
  const fullCarFare = route ? (route.distanceKm * fuel + toll) / (seatsN + 1) : 0;
  const departAt = new Date(`${f.date}T${f.time}`);

  const canNext = [
    f.from.trim().length > 1,
    f.to.trim().length > 1 && f.to.trim().toLowerCase() !== f.from.trim().toLowerCase(),
    Boolean(route),
    Boolean(ai),
    !isNaN(departAt) && departAt > new Date(),
    seatsN >= 1 && seatsN <= 6,
    fuel >= 1,
    true,
  ][step];

  const publish = () =>
    run(async () => {
      await api('/rides', {
        method: 'POST',
        body: {
          from: f.from.trim(), to: f.to.trim(), routeIndex: f.routeIndex, stops: chosen, departAt: departAt.toISOString(),
          seats: seatsN, fuelCostPerKm: fuel, tollTotal: toll, luggageCapacity: f.luggageCapacity,
        },
      });
      nav.tab('rides');
    });

  const allStops = ai ? [...ai.stops.slice(1, -1), ...ai.candidates.filter((c) => !ai.stops.some((s) => s.name === c.name))].sort((a, b) => a.km - b.km) : [];
  const toggle = (name) => setChosen((c) => (c.includes(name) ? c.filter((n) => n !== name) : [...c, name]));

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Progress value={(step + 1) / STEPS.length} />
        <P muted>Step {step + 1} of {STEPS.length}</P>
        <H1>{STEPS[step]}</H1>

        {step === 0 && <TownInput label="Starting town" placeholder="e.g. Thiruvananthapuram" value={f.from} onChange={(v) => set({ from: v })} towns={towns} />}
        {step === 1 && <TownInput label="Destination" placeholder="e.g. Pathanamthitta" value={f.to} onChange={(v) => set({ to: v })} towns={towns} />}

        {step === 2 && (
          <>
            {routes ? (
              <Map height={300} routes={routes.map((r, i) => ({ points: r.polyline, color: ROUTE_COLORS[i], weight: i === f.routeIndex ? 7 : 4, opacity: i === f.routeIndex ? 1 : 0.5 }))} />
            ) : null}
            {routes?.map((r, i) => (
              <Card key={i} onPress={() => (set({ routeIndex: i }), setAi(null))} style={{ borderWidth: 2, borderColor: i === f.routeIndex ? ROUTE_COLORS[i] : 'transparent' }}>
                <Row>
                  <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: ROUTE_COLORS[i] }} />
                  <Text style={{ flex: 1, fontWeight: '700', fontSize: 16 }}>{r.label}</Text>
                  <P muted>{r.distanceKm} km · {Math.floor(r.durationMin / 60)}h{String(r.durationMin % 60).padStart(2, '0')}</P>
                </Row>
              </Card>
            ))}
          </>
        )}

        {step === 3 && (
          <>
            {ai ? (
              <>
                <Notice>{ai.ai ? 'Gemini picked these stops from real towns on your route. Tap to remove or add.' : 'AI is unavailable, so here are the towns on your route. Tap to remove or add.'}</Notice>
                <Map
                  height={260}
                  routes={[{ points: route.polyline }]}
                  markers={[ai.stops[0], ...allStops.filter((s) => chosen.includes(s.name)), ai.stops.at(-1)].map((s) => ({ lat: s.lat, lng: s.lng, label: s.name, color: colors.road }))}
                />
                {allStops.map((s) => {
                  const on = chosen.includes(s.name);
                  return (
                    <Pressable key={s.name} onPress={() => toggle(s.name)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                      <Card style={{ flexDirection: 'row', gap: 10, alignItems: 'center', opacity: on ? 1 : 0.6 }}>
                        <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.bg, alignItems: 'center', justifyContent: 'center' }}>{on ? <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>✓</Text> : null}</View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontWeight: '600', fontSize: 15 }}>{s.name} <Text style={{ color: colors.muted, fontWeight: '400' }}>· {Math.round(s.km)} km</Text></Text>
                          {s.reason ? <P muted style={{ fontSize: 13 }}>{s.reason}</P> : null}
                        </View>
                        {s.reason && on ? <Badge text="AI pick" color={colors.text} bg={colors.accentSoft} /> : null}
                      </Card>
                    </Pressable>
                  );
                })}
              </>
            ) : null}
          </>
        )}

        {step === 4 && (
          <Card style={{ gap: 12 }}>
            <Text style={{ fontWeight: '600', color: colors.muted }}>Date</Text>
            <View style={wrap}>
              {NEXT_DAYS().map((d, i) => <Chip key={d} label={dayLabel(d, i)} active={f.date === d} onPress={() => set({ date: d })} />)}
            </View>
            {Platform.OS === 'web' ? (
              <View style={pickerBox}>
                <Text style={{ color: colors.muted }}>Another date</Text>
                <input type="date" aria-label="Pick a date" min={isoDate(Date.now())} value={f.date} onChange={(e) => e.target.value && set({ date: e.target.value })} style={webPicker} />
              </View>
            ) : null}

            <Text style={{ fontWeight: '600', color: colors.muted, marginTop: 8 }}>Departure time</Text>
            <View style={wrap}>
              {TIMES.map((t) => (
                <Chip key={t} label={clock(t)} active={f.time === t} disabled={new Date(`${f.date}T${t}`) <= new Date()} onPress={() => set({ time: t })} />
              ))}
            </View>
            {Platform.OS === 'web' ? (
              <View style={pickerBox}>
                <Text style={{ color: colors.muted }}>Exact time</Text>
                <input type="time" aria-label="Pick a time" step={300} value={f.time} onChange={(e) => e.target.value && set({ time: e.target.value })} style={webPicker} />
              </View>
            ) : (
              <Input label="Exact time (24h)" placeholder="08:00" value={f.time} onChangeText={(v) => set({ time: v })} />
            )}

            {isNaN(departAt) ? null : departAt > new Date() ? (
              <P>Leaving <Text style={{ fontWeight: '700', color: colors.ink }}>{dayLabel(f.date, NEXT_DAYS().indexOf(f.date))} at {clock(f.time)}</Text></P>
            ) : (
              <ErrorText error="That time has already passed. Pick a later one." />
            )}
          </Card>
        )}

        {step === 5 && (
          <Card style={{ gap: 12 }}>
            <Row>
              <Text style={{ flex: 1, fontSize: 16, fontWeight: '600' }}>Seats to offer: {seatsN}</Text>
              <Button small variant="ghost" title="−" onPress={() => set({ seats: Math.max(1, seatsN - 1) })} />
              <Button small variant="ghost" title="+" onPress={() => set({ seats: Math.min(6, seatsN + 1) })} />
            </Row>
            <Text style={{ fontWeight: '600', color: colors.muted }}>Luggage space per passenger</Text>
            <Row>
              {['small', 'medium', 'large'].map((l) => <Chip key={l} label={l} active={f.luggageCapacity === l} onPress={() => set({ luggageCapacity: l })} />)}
            </Row>
          </Card>
        )}

        {step === 6 && (
          <Card style={{ gap: 12 }}>
            <Input label="Fuel cost per km (₹), worked out from your mileage and today's fuel price" keyboardType="numeric" value={String(f.fuelCostPerKm)} onChangeText={(v) => set({ fuelCostPerKm: v })} />
            <Input label="Total tolls on this route (₹)" keyboardType="numeric" value={String(f.tollTotal)} onChangeText={(v) => set({ tollTotal: v })} />
            <Notice>
              Trip cost {money(route.distanceKm * fuel + toll)} for {route.distanceKm} km. With a full car, a passenger riding the whole way pays about {money(fullCarFare)}.
              Shorter trips pay only for their segment.
            </Notice>
          </Card>
        )}

        {step === 7 && (
          <Card style={{ gap: 6 }}>
            <H2>{f.from} → {f.to}</H2>
            <P muted>{route.label} · {route.distanceKm} km</P>
            {[
              ['Leaves', departAt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })],
              ['Stops', chosen.length ? chosen.join(', ') : 'None'],
              ['Seats', `${seatsN}, ${f.luggageCapacity} bags`],
              ['Fuel and tolls', `${money(fuel)} per km, ${money(toll)} tolls`],
            ].map(([k, v]) => (
              <Row key={k} style={{ alignItems: 'flex-start', paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }}>
                <P muted style={{ width: 120 }}>{k}</P>
                <P style={{ flex: 1 }}>{v}</P>
              </Row>
            ))}
          </Card>
        )}

        {state.busy ? <Loading /> : null}
        <ErrorText error={state.error} />
      </Screen>
      <Row style={{ padding: 12, backgroundColor: colors.bg, borderTopWidth: 1, borderColor: colors.border, justifyContent: 'center' }}>
        {step > 0 ? <Button variant="ghost" title="Back" onPress={() => setStep(step - 1)} /> : null}
        {step < STEPS.length - 1 ? (
          <Button title="Continue" onPress={() => setStep(step + 1)} disabled={!canNext || state.busy} style={{ flex: 1, maxWidth: 400 }} />
        ) : (
          <Button variant="accent" title="Publish ride" onPress={publish} loading={state.busy} style={{ flex: 1, maxWidth: 400 }} />
        )}
      </Row>
    </View>
  );
}
