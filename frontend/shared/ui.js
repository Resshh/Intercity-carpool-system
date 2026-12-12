// RideSync UI kit shared by the shell and every MFE.
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius, shadow, shadowSm, inked } from './theme';

// ---------- formatting ----------
export const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
export const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
export const money = (n) => `₹${Math.round(Number(n) || 0)}`;
export const duration = (a, b) => {
  const min = Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000));
  return min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}` : `${min} min`;
};
export const isoDate = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

// ---------- layout ----------
export function Screen({ children, wide, scroll = true, style }) {
  const inner = <View style={[s.inner, { maxWidth: wide ? 1080 : 720 }, style]}>{children}</View>;
  return scroll ? (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      {inner}
    </ScrollView>
  ) : (
    <View style={s.screen}>{inner}</View>
  );
}

export const Row = ({ children, style, gap = 8 }) => <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
export const H1 = ({ children, style }) => <Text style={[s.h1, style]}>{children}</Text>;
export const H2 = ({ children, style }) => <Text style={[s.h2, style]}>{children}</Text>;
export const P = ({ children, style, muted, ...rest }) => (
  <Text style={[s.p, muted && { color: colors.muted }, style]} {...rest}>
    {children}
  </Text>
);

export function Card({ children, style, onPress }) {
  if (!onPress) return <View style={[s.card, style]}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }, style]} accessibilityRole="button">
      {children}
    </Pressable>
  );
}

// ---------- controls ----------
const variants = {
  primary: { bg: colors.primary, fg: '#fff' },
  accent: { bg: colors.accent, fg: colors.ink },
  ghost: { bg: colors.bg, fg: colors.ink },
  danger: { bg: colors.danger, fg: '#fff' },
};

export function Button({ title, onPress, variant = 'primary', disabled, loading, small, style }) {
  const v = variants[variant];
  const off = disabled || loading;
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      style={({ pressed }) => [s.btn, small && s.btnSmall, { backgroundColor: v.bg, opacity: off ? 0.5 : 1 }, pressed && !off ? s.pressed : null, style]}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : <Text style={[s.btnText, small && { fontSize: 14 }, { color: v.fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Input({ label, style, ...props }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput placeholderTextColor={colors.muted} style={[s.input, style]} {...props} />
    </View>
  );
}

export const Chip = ({ label, onPress, active }) => (
  <Pressable onPress={onPress} style={[s.chip, active && { backgroundColor: colors.accent }]} accessibilityRole="button">
    <Text style={{ color: colors.ink, fontWeight: active ? '800' : '600', fontSize: 14 }}>{label}</Text>
  </Pressable>
);

export const Badge = ({ text, color = colors.ink, bg = colors.accentSoft }) => (
  <View style={[s.badge, { backgroundColor: bg }]}>
    <Text style={{ color, fontSize: 12, fontWeight: '700' }}>{text}</Text>
  </View>
);
export const Verified = () => <Badge text="✓ Verified" />;

export const ErrorText = ({ error }) => (error ? <Text style={s.error}>{error.message || String(error)}</Text> : null);
export const Notice = ({ children, tone = 'info' }) => (
  <View style={[s.notice, tone === 'warn' && { backgroundColor: colors.primarySoft }, tone === 'danger' && { backgroundColor: colors.dangerSoft }]}>
    <Text style={{ color: colors.text, fontSize: 14 }}>{children}</Text>
  </View>
);
export const Loading = () => <ActivityIndicator style={{ margin: 24 }} color={colors.primary} />;
export const Progress = ({ value }) => (
  <View style={s.progress}>
    <View style={{ width: `${Math.round(value * 100)}%`, height: '100%', backgroundColor: colors.accent, borderRadius: 5 }} />
  </View>
);

export const Logo = ({ size = 28 }) => (
  <Row gap={8}>
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.tangerine, ...inked, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size * 0.5, height: 4, backgroundColor: colors.accent, borderRadius: 2, transform: [{ rotate: '-35deg' }] }} />
    </View>
    <Text style={{ fontSize: size * 0.8, fontWeight: '900', color: colors.ink, letterSpacing: -0.5 }}>RideSync</Text>
  </Row>
);

/** Free-text town field with suggestions from the BFF town list. */
export function TownInput({ label, value, onChange, towns = [], placeholder }) {
  const [open, setOpen] = useState(false);
  const q = value.trim().toLowerCase();
  const hits = open && q ? towns.filter((t) => t.toLowerCase().includes(q) && t.toLowerCase() !== q).slice(0, 6) : [];
  return (
    <View>
      <Input label={label} value={value} placeholder={placeholder} onChangeText={(t) => (onChange(t), setOpen(true))} onBlur={() => setTimeout(() => setOpen(false), 200)} />
      {hits.map((t) => (
        <Pressable key={t} onPress={() => (onChange(t), setOpen(false))} style={s.suggest}>
          <Text style={{ fontSize: 15 }}>📍 {t}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// ---------- trip pieces ----------
/** Vertical timeline: [{time, name, sub}] */
export function Timeline({ points }) {
  return (
    <View>
      {points.map((p, i) => (
        <View key={`${p.name}-${i}`} style={{ flexDirection: 'row', minHeight: i === points.length - 1 ? 0 : 44 }}>
          <Text style={{ width: 52, fontWeight: '700', color: colors.text }}>{p.time ? time(p.time) : ''}</Text>
          <View style={{ width: 18, alignItems: 'center' }}>
            <View style={[s.dot, (i === 0 || i === points.length - 1) && { backgroundColor: colors.tangerine }]} />
            {i < points.length - 1 ? <View style={s.line} /> : null}
          </View>
          <View style={{ flex: 1, paddingBottom: 12 }}>
            <Text style={{ fontWeight: '700', color: colors.text, fontSize: 15 }}>{p.name}</Text>
            {p.sub ? <Text style={{ color: colors.muted, fontSize: 13 }}>{p.sub}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

const luggageIcon = { small: '🎒', medium: '🧳', large: '🧳🧳' };
export const Luggage = ({ size }) => <Text style={{ color: colors.muted, fontSize: 13 }}>{luggageIcon[size] || '🎒'} {size}</Text>;

export const Avatar = ({ name = '?', size = 32 }) => (
  <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.accent, borderWidth: 1.5, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ fontWeight: '900', color: colors.ink }}>{name[0]?.toUpperCase()}</Text>
  </View>
);

/** Search-result card: { pickup:{name,time}, drop:{name,time}, pricePerSeat, seatsLeft, luggageCapacity, driver } */
export function TripCard({ ride, onPress }) {
  return (
    <Card onPress={onPress} style={{ gap: 12 }}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Timeline
            points={[
              { time: ride.pickup.time, name: ride.pickup.name, sub: duration(ride.pickup.time, ride.drop.time) },
              { time: ride.drop.time, name: ride.drop.name },
            ]}
          />
        </View>
        <View style={{ backgroundColor: colors.accent, ...inked, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, ...shadowSm }}>
          <Text style={{ fontSize: 18, fontWeight: '900', color: colors.ink }}>{money(ride.pricePerSeat)}</Text>
        </View>
      </Row>
      <View style={s.divider} />
      <Row style={{ flexWrap: 'wrap' }}>
        <Avatar name={ride.driver.name} />
        <Text style={{ fontWeight: '700' }}>{ride.driver.name}</Text>
        {ride.driver.rating ? <Text style={{ color: colors.muted }}>★ {ride.driver.rating}</Text> : null}
        {ride.driver.verified ? <Verified /> : null}
        <View style={{ flex: 1 }} />
        <Luggage size={ride.luggageCapacity} />
        <Text style={{ color: colors.muted, fontSize: 13 }}>· {ride.seatsLeft} seat{ride.seatsLeft === 1 ? '' : 's'} left</Text>
      </Row>
    </Card>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgSoft },
  inner: { width: '100%', alignSelf: 'center', padding: 16, gap: 14 },
  h1: { fontSize: 30, fontWeight: '900', color: colors.ink, letterSpacing: -0.8 },
  h2: { fontSize: 19, fontWeight: '900', color: colors.ink },
  p: { fontSize: 16, color: colors.text, lineHeight: 22 },
  label: { fontSize: 14, fontWeight: '600', color: colors.muted },
  card: { backgroundColor: colors.bg, borderRadius: radius, padding: 16, ...inked, ...shadow },
  btn: { minHeight: 48, borderRadius: 24, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', ...inked, ...shadowSm },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: '0px 0px 0px #1C1917' },
  btnSmall: { minHeight: 44, paddingHorizontal: 14 },
  btnText: { fontSize: 16, fontWeight: '800' },
  input: { minHeight: 48, borderRadius: 14, ...inked, backgroundColor: colors.bg, paddingHorizontal: 14, fontSize: 16, color: colors.text },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.bg },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, borderWidth: 1.5, borderColor: colors.ink },
  error: { color: colors.danger, fontSize: 14 },
  notice: { backgroundColor: colors.accentSoft, padding: 12, borderRadius: 14, borderWidth: 1.5, borderColor: colors.ink },
  progress: { height: 10, backgroundColor: colors.bg, borderRadius: 5, overflow: 'hidden', borderWidth: 1.5, borderColor: colors.ink },
  suggest: { paddingVertical: 12, paddingHorizontal: 14, backgroundColor: colors.bg, borderWidth: 1.5, borderTopWidth: 0, borderColor: colors.ink },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.bg, marginTop: 4 },
  line: { flex: 1, width: 2, backgroundColor: colors.ink, marginVertical: 2 },
  divider: { height: 1, backgroundColor: colors.border },
});
