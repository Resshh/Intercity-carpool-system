// Home page hero: headline + illustrated trip panel, the wide search bar and three feature columns.
// Used by the logged-out landing page (shell) and the logged-in Search tab.
import { useState } from 'react';
import { Platform, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Card, Timeline, Avatar, colors, shadow, inked } from '@ridesync/shared';

export const useWide = () => useWindowDimensions().width >= 760;

const fieldText = { fontSize: 16, color: colors.text, paddingVertical: 2 };
const webInput = { border: 0, outline: 'none', background: 'transparent', fontSize: 16, fontFamily: 'inherit', color: colors.text, padding: 0, width: '100%' };

const Cell = ({ label, children, style }) => (
  <View style={[{ flex: 1, paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center', minHeight: 60 }, style]}>
    <Text style={{ fontSize: 12, fontWeight: '800', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</Text>
    {children}
  </View>
);
const Divider = ({ wide }) => (wide ? <View style={{ width: 1.5, backgroundColor: colors.ink, marginVertical: 12 }} /> : <View style={{ height: 1.5, backgroundColor: colors.ink }} />);

/** Date field: the browser's native date picker on web, typed YYYY-MM-DD on the phone. */
function DateField({ value, onChange }) {
  if (Platform.OS === 'web') return <input type="date" aria-label="Departure date" value={value} onChange={(e) => onChange(e.target.value)} style={webInput} />;
  return <TextInput style={fieldText} placeholder="Any day (YYYY-MM-DD)" placeholderTextColor={colors.muted} value={value} onChangeText={onChange} />;
}

export function SearchBar({ towns = [], onSearch, initial = {} }) {
  const wide = useWide();
  const [from, setFrom] = useState(initial.from || '');
  const [to, setTo] = useState(initial.to || '');
  const [date, setDate] = useState(initial.date || '');
  const [seats, setSeats] = useState(initial.seats || 1);
  const [focus, setFocus] = useState(null); // 'from' | 'to'

  const q = (focus === 'from' ? from : focus === 'to' ? to : '').trim().toLowerCase();
  const hits = q ? towns.filter((t) => t.toLowerCase().includes(q) && t.toLowerCase() !== q).slice(0, 6) : [];
  const pick = (t) => ((focus === 'from' ? setFrom : setTo)(t), setFocus(null));
  const ready = from.trim() && to.trim();
  const go = () => ready && onSearch({ from: from.trim(), to: to.trim(), date, seats });
  const box = { backgroundColor: colors.bg, ...inked, borderRadius: 20, overflow: 'hidden', ...shadow };
  const town = (value, set, name) => (
    <TextInput
      style={fieldText}
      placeholder="Town or city"
      placeholderTextColor={colors.muted}
      value={value}
      onChangeText={(t) => (set(t), setFocus(name))}
      onFocus={() => setFocus(name)}
      onBlur={() => setTimeout(() => setFocus((f) => (f === name ? null : f)), 200)}
      onSubmitEditing={go}
      accessibilityLabel={name === 'from' ? 'Leaving from' : 'Going to'}
    />
  );

  return (
    <View style={{ gap: 12 }}>
      <View style={[box, { flexDirection: wide ? 'row' : 'column' }]}>
        <Cell label="From">{town(from, setFrom, 'from')}</Cell>
        <Divider wide={wide} />
        <Cell label="To">{town(to, setTo, 'to')}</Cell>
      </View>
      {hits.length ? (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          {hits.map((t) => (
            <Pressable key={t} onPress={() => pick(t)} style={({ pressed }) => ({ paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.accentSoft : colors.bg })}>
              <Text style={{ fontSize: 15 }}>📍 {t}</Text>
            </Pressable>
          ))}
        </Card>
      ) : null}
      <View style={[box, { flexDirection: wide ? 'row' : 'column' }]}>
        <Cell label="Departure">
          <DateField value={date} onChange={setDate} />
        </Cell>
        <Divider wide={wide} />
        <Cell label="Passengers">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[fieldText, { flex: 1 }]}>{seats} passenger{seats > 1 ? 's' : ''}</Text>
            {[['−', -1], ['+', 1]].map(([s, d]) => (
              <Pressable key={s} onPress={() => setSeats(Math.min(6, Math.max(1, seats + d)))} accessibilityLabel={d > 0 ? 'More passengers' : 'Fewer passengers'} style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 18, color: colors.ink, fontWeight: '900' }}>{s}</Text>
              </Pressable>
            ))}
          </View>
        </Cell>
        <Pressable
          onPress={go}
          accessibilityRole="button"
          accessibilityState={{ disabled: !ready }}
          style={({ pressed }) => ({ flex: wide ? 0.8 : undefined, minHeight: 60, backgroundColor: colors.primary, borderColor: colors.ink, [wide ? 'borderLeftWidth' : 'borderTopWidth']: 2, alignItems: 'center', justifyContent: 'center', opacity: !ready ? 0.6 : pressed ? 0.85 : 1 })}
        >
          <Text style={{ fontSize: 17, fontWeight: '900', color: '#fff' }}>Search 🔍</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Our own illustration instead of a photo: a sample shared trip on a teal panel. */
function TripArt({ height, wide }) {
  const t = (h, m) => new Date(2026, 0, 1, h, m).toISOString();
  return (
    <View style={{ flex: wide ? 1 : undefined, height, backgroundColor: colors.tangerine, borderRadius: 28, ...inked, ...shadow, overflow: 'hidden', justifyContent: 'center', padding: 24 }}>
      <View style={{ position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: colors.accent, ...inked, top: -70, right: -60 }} />
      <View style={{ position: 'absolute', width: 140, height: 140, borderRadius: 70, backgroundColor: colors.bgSoft, ...inked, bottom: -40, left: -30 }} />
      <Card style={{ gap: 10, maxWidth: 340, alignSelf: 'center', width: '100%' }}>
        <Timeline
          points={[
            { time: t(9, 0), name: 'Thiruvananthapuram', sub: 'Arun + 2 riders' },
            { time: t(10, 10), name: 'Kottarakkara', sub: 'Anu drops off' },
            { time: t(10, 29), name: 'Adoor', sub: 'Joseph joins' },
            { time: t(11, 5), name: 'Pathanamthitta' },
          ]}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {['A', 'A', 'J'].map((n, i) => <Avatar key={i} name={n} size={28} />)}
          <Text style={{ flex: 1, color: colors.muted, fontSize: 13 }}>Fuel split by km shared</Text>
          <Text style={{ fontWeight: '900', color: colors.ink, backgroundColor: colors.accent, paddingHorizontal: 6, borderRadius: 6 }}>✓ Verified</Text>
        </View>
      </Card>
    </View>
  );
}

export function Hero({ title = 'Share the ride.\nSplit the cost.', sub = 'Verified intercity carpools across Kerala and beyond.' }) {
  const wide = useWide();
  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: 24, alignItems: wide ? 'center' : 'stretch' }}>
      <View style={{ flex: wide ? 1 : undefined, gap: 10 }}>
        <Text style={{ fontSize: wide ? 56 : 38, lineHeight: wide ? 60 : 42, fontWeight: '900', color: colors.ink, letterSpacing: -1.5 }}>{title}</Text>
        <Text style={{ fontSize: 17, color: colors.muted }}>{sub}</Text>
      </View>
      <TripArt height={wide ? 340 : 260} wide={wide} />
    </View>
  );
}

const FEATURES = [
  ['🛣️', 'Every town on the highway', 'Book between any two stops on a route — not just the big cities at each end.'],
  ['⚖️', 'Pay only for your stretch', 'Fuel and tolls are split by the kilometres you actually share. No surge, ever.'],
  ['🛡️', 'Verified and watched over', 'Licence-checked drivers, live trip sharing with family, SOS and route alerts.'],
];

export function Features() {
  const wide = useWide();
  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: 24, paddingVertical: 8 }}>
      {FEATURES.map(([icon, title, text]) => (
        <View key={title} style={{ flex: 1, gap: 8, backgroundColor: colors.bg, borderRadius: 20, padding: 18, ...inked }}>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, ...inked, ...shadow, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 24 }}>{icon}</Text>
          </View>
          <Text style={{ fontSize: 19, fontWeight: '900', color: colors.ink }}>{title}</Text>
          <Text style={{ fontSize: 15, color: colors.muted, lineHeight: 21 }}>{text}</Text>
        </View>
      ))}
    </View>
  );
}
