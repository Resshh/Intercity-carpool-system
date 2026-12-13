// Home page pieces shared by the logged-out landing (shell) and the logged-in Search tab:
// hero (headline + stacked pickup/drop-off fields + map), route suggestions, feature rows, footer.
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { Text, TextInput, Button, Logo, Map, colors, useSuggestKeys } from '@ridesync/shared';

export const useWide = () => useWindowDimensions().width >= 900;

const webDate = { border: 0, outline: 'none', background: 'transparent', fontSize: 15, fontFamily: 'SchibstedGrotesk_500Medium, system-ui', color: colors.ink, padding: 0, width: 128 };

/** The line joining the pickup dot and drop-off square fills in once both are real towns. */
function useFill(on) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) return v.setValue(0);
    let stop = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (stop) return;
      if (reduce) return v.setValue(1);
      Animated.timing(v, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
    });
    return () => {
      stop = true;
    };
  }, [on, v]);
  return v;
}

const Pill = ({ children }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.field }}>{children}</View>
);
const Round = ({ label, onPress, disabled }) => (
  <Pressable
    onPress={disabled ? undefined : onPress}
    accessibilityLabel={label === '+' ? 'More seats' : 'Fewer seats'}
    accessibilityState={{ disabled }}
    style={({ pressed }) => ({ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.border : colors.bg, opacity: disabled ? 0.4 : 1 })}
  >
    <Text style={{ fontSize: 16, fontWeight: '600', lineHeight: 18 }}>{label === '-' ? '−' : '+'}</Text>
  </Pressable>
);

/** Headline, stacked From/To fields, date + seats pills and the search button. */
export function SearchPanel({ towns = [], onSearch, title, sub, initial = {} }) {
  const wide = useWide();
  const [from, setFrom] = useState(initial.from || '');
  const [to, setTo] = useState(initial.to || '');
  const [date, setDate] = useState(initial.date || '');
  const [seats, setSeats] = useState(initial.seats || 1);
  const [focus, setFocus] = useState(null); // 'from' | 'to'

  const known = (t) => towns.some((x) => x.toLowerCase() === t.trim().toLowerCase());
  const fill = useFill(known(from) && known(to));
  const q = (focus === 'from' ? from : focus === 'to' ? to : '').trim().toLowerCase();
  const hits = q ? towns.filter((t) => t.toLowerCase().includes(q) && t.toLowerCase() !== q).slice(0, 6) : [];
  // Picked on press-in: the input blurs on mouse-down and closes the list 200ms later, so a slow click lost the pick.
  const pick = (t) => ((focus === 'from' ? setFrom : setTo)(t), setFocus(null));
  const keys = useSuggestKeys(hits, pick, () => setFocus(null));
  const ready = from.trim() && to.trim();
  const go = () => ready && onSearch({ from: from.trim(), to: to.trim(), date, seats });

  const field = (value, set, name, marker) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.field, borderRadius: 8, minHeight: 52, paddingLeft: 16, borderWidth: 2, borderColor: focus === name ? colors.primary : colors.field }}>
      {marker}
      <TextInput
        style={{ flex: 1, fontSize: 16, color: colors.ink, paddingHorizontal: 14, paddingVertical: 12, outlineStyle: 'none' }}
        placeholder={name === 'from' ? 'Leaving from' : 'Going to'}
        value={value}
        onChangeText={(t) => (set(t), setFocus(name))}
        onFocus={() => setFocus(name)}
        onBlur={() => setTimeout(() => setFocus((f) => (f === name ? null : f)), 200)}
        onKeyPress={keys.onKeyPress}
        onSubmitEditing={go}
        accessibilityLabel={name === 'from' ? 'Leaving from' : 'Going to'}
      />
    </View>
  );

  return (
    <View style={{ gap: 20, width: '100%', maxWidth: wide ? 460 : undefined }}>
      <View style={{ gap: 10 }}>
        <Text accessibilityRole="header" style={{ fontSize: wide ? 52 : 38, lineHeight: wide ? 58 : 44, fontWeight: '700', letterSpacing: -1.4, color: colors.ink }}>{title}</Text>
        {sub ? <Text style={{ fontSize: 17, lineHeight: 25, color: colors.muted }}>{sub}</Text> : null}
      </View>

      <View style={{ gap: 10 }}>
        <View style={{ gap: 10 }}>
          {field(from, setFrom, 'from', <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.ink }} />)}
          {field(to, setTo, 'to', <View style={{ width: 10, height: 10, backgroundColor: colors.plum }} />)}
          <View pointerEvents="none" style={{ position: 'absolute', left: 21, top: 31, height: 52, width: 1.5, backgroundColor: colors.border }}>
            <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.ink, transformOrigin: 'top', transform: [{ scaleY: fill }] }} />
          </View>
        </View>
        {hits.length ? (
          <View style={{ backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: 8, overflow: 'hidden' }}>
            {hits.map((t, i) => (
              <Pressable key={t} onPressIn={() => pick(t)} accessibilityState={{ selected: i === keys.active }} style={({ pressed, hovered }) => ({ paddingVertical: 12, paddingHorizontal: 16, backgroundColor: pressed || hovered || i === keys.active ? colors.field : colors.bg })}>
                <Text style={{ fontSize: 15 }}>{t}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Pill>
            {Platform.OS === 'web' ? (
              <input type="date" aria-label="Date" min={new Date().toLocaleDateString('en-CA')} value={date} onChange={(e) => setDate(e.target.value)} style={webDate} />
            ) : (
              <TextInput style={{ fontSize: 15, minWidth: 120 }} placeholder="Any day (YYYY-MM-DD)" value={date} onChangeText={setDate} />
            )}
          </Pill>
          <Pill>
            <Round label="-" disabled={seats <= 1} onPress={() => setSeats(seats - 1)} />
            <Text style={{ fontSize: 15, fontWeight: '500' }}>{seats} seat{seats > 1 ? 's' : ''}</Text>
            <Round label="+" disabled={seats >= 6} onPress={() => setSeats(seats + 1)} />
          </Pill>
        </View>
      </View>
      <Button title="See rides" onPress={go} disabled={!ready} style={{ alignSelf: wide ? 'flex-start' : 'stretch', paddingHorizontal: 28, minHeight: 52 }} />
    </View>
  );
}

/** Two columns on wide screens: search on the left, the map of Kerala on the right. */
export function Hero(props) {
  const wide = useWide();
  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: 48, alignItems: 'center' }}>
      <SearchPanel {...props} />
      {wide ? (
        <View style={{ flex: 1, alignSelf: 'stretch', minHeight: 480 }}>
          <Map height={520} />
        </View>
      ) : null}
    </View>
  );
}

export const POPULAR = [
  ['Thiruvananthapuram', 'Kochi'],
  ['Kochi', 'Kozhikode'],
  ['Thiruvananthapuram', 'Pathanamthitta'],
  ['Kochi', 'Bengaluru'],
  ['Thiruvananthapuram', 'Chennai'],
  ['Thiruvananthapuram', 'Adoor'],
];

const MiniRoute = () => (
  <View style={{ alignItems: 'center', paddingTop: 6 }}>
    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.ink }} />
    <View style={{ width: 1.5, height: 16, backgroundColor: colors.ink }} />
    <View style={{ width: 10, height: 10, backgroundColor: colors.plum }} />
  </View>
);

/** Suggestion cards: one per route, grey fill, a small "See rides" pill. */
export function RouteCards({ title = 'Popular routes', routes = POPULAR, onPick }) {
  const wide = useWide();
  return (
    <View style={{ gap: 20 }}>
      <Text accessibilityRole="header" style={{ fontSize: wide ? 34 : 28, fontWeight: '700', letterSpacing: -0.8 }}>{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        {routes.map(([from, to]) => (
          <Pressable
            key={from + to}
            onPress={() => onPick({ from, to, date: '', seats: 1 })}
            accessibilityRole="button"
            accessibilityLabel={`See rides from ${from} to ${to}`}
            style={({ hovered, pressed }) => ({
              width: wide ? undefined : '100%', flexBasis: wide ? '30%' : undefined, flexGrow: 1, borderRadius: 12, padding: 18,
              backgroundColor: hovered ? '#ECE8EC' : colors.field, flexDirection: 'row', gap: 14, transform: [{ scale: pressed ? 0.98 : 1 }],
            })}
          >
            <MiniRoute />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 17, fontWeight: '600' }} numberOfLines={1}>{from}</Text>
              <Text style={{ fontSize: 17, fontWeight: '600' }} numberOfLines={1}>{to}</Text>
              <View style={{ marginTop: 12, alignSelf: 'flex-start', backgroundColor: colors.bg, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }}>
                <Text style={{ fontSize: 14, fontWeight: '500' }}>See rides</Text>
              </View>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Illustration panels drawn from the product itself, not stock photos. */
function StopsPanel() {
  const stops = ['Thiruvananthapuram', 'Kollam', 'Alappuzha', 'Kochi'];
  return (
    <View style={{ backgroundColor: colors.primary, borderRadius: 16, padding: 36, justifyContent: 'center', minHeight: 340 }}>
      {stops.map((s, i) => (
        <View key={s} style={{ flexDirection: 'row', gap: 18 }}>
          <View style={{ alignItems: 'center', width: 16 }}>
            <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 3, borderColor: colors.plum, backgroundColor: i === 0 || i === stops.length - 1 ? colors.plum : colors.primary }} />
            {i < stops.length - 1 ? <View style={{ width: 2, height: 46, backgroundColor: '#3A4B73' }} /> : null}
          </View>
          <View style={{ marginTop: -4 }}>
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: '600' }}>{s}</Text>
            <Text style={{ color: '#AEB7CC', fontSize: 14 }}>{i === 0 ? 'Driver starts here' : i === stops.length - 1 ? 'Driver ends here' : 'Riders can join or leave'}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function SplitPanel() {
  // The road cut into stretches; each bar is one person sharing that stretch's cost.
  const parts = [
    ['Kochi to Thrissur', 2],
    ['Thrissur to Kozhikode', 4],
  ];
  return (
    <View style={{ backgroundColor: colors.plumSoft, borderRadius: 16, padding: 36, justifyContent: 'center', gap: 26, minHeight: 340 }}>
      {parts.map(([label, people]) => (
        <View key={label} style={{ gap: 10 }}>
          <Text style={{ fontSize: 18, fontWeight: '600', color: colors.ink }}>{label}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {Array.from({ length: 4 }, (_, i) => (
              <View key={i} style={{ flex: 1, height: 14, borderRadius: 7, backgroundColor: i >= people ? '#E5DAE2' : i === 0 ? colors.primary : colors.plum }} />
            ))}
          </View>
          <Text style={{ fontSize: 14, color: colors.plumDeep }}>{people} people in the car, cost split {people} ways</Text>
        </View>
      ))}
    </View>
  );
}

function FeatureRow({ title, text, cta, onPress, panel, flip }) {
  const wide = useWide();
  return (
    <View style={{ flexDirection: wide ? (flip ? 'row-reverse' : 'row') : 'column', gap: wide ? 64 : 24, alignItems: wide ? 'center' : 'stretch' }}>
      <View style={{ flex: wide ? 1 : undefined }}>{panel}</View>
      <View style={{ flex: wide ? 1 : undefined, gap: 14 }}>
        <Text accessibilityRole="header" style={{ fontSize: wide ? 40 : 30, lineHeight: wide ? 46 : 36, fontWeight: '700', letterSpacing: -1 }}>{title}</Text>
        <Text style={{ fontSize: 17, lineHeight: 26, color: colors.muted, maxWidth: 480 }}>{text}</Text>
        {cta ? <Button title={cta} onPress={onPress} style={{ alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 24 }} /> : null}
      </View>
    </View>
  );
}

export function Features({ onOffer, offerLabel = 'Offer a ride' }) {
  return (
    <View style={{ gap: 72 }}>
      <FeatureRow
        panel={<StopsPanel />}
        title="Drive the trip you're already making"
        text="Post your route and the towns you'll pass. Riders can join or leave at any stop on the way, and pay their share of fuel and tolls."
        cta={offerLabel}
        onPress={onOffer}
      />
      <FeatureRow
        flip
        panel={<SplitPanel />}
        title="Pay only for your part of the road"
        text="Every stretch of the route is split between the people in the car on it, driver included. Ride half the way, pay for half the way."
      />
    </View>
  );
}

export function Footer() {
  return (
    <View style={{ backgroundColor: colors.primary, paddingVertical: 48, paddingHorizontal: 20, marginTop: 24 }}>
      <View style={{ width: '100%', maxWidth: 1120, alignSelf: 'center', gap: 14 }}>
        <Logo size={28} light />
        <Text style={{ color: '#AEB7CC', fontSize: 15, maxWidth: 420, lineHeight: 22 }}>Verified intercity carpools across Kerala and beyond. Share the drive, split the fuel.</Text>
        <Text style={{ color: '#AEB7CC', fontSize: 13, marginTop: 24 }}>© 2026 RideSync</Text>
      </View>
    </View>
  );
}
