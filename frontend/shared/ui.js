// RideSync UI kit shared by the shell and every MFE.
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput as RNTextInput, View, useWindowDimensions } from 'react-native';
import { colors, radius, fontFor } from './theme';

// ---------- formatting ----------
export const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
export const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
export const money = (n) => `₹${Math.round(Number(n) || 0)}`;
export const duration = (a, b) => {
  const min = Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000));
  return min >= 60 ? `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m` : `${min} min`;
};
export const isoDate = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

// ---------- type ----------
/** Text in Schibsted Grotesk: fontWeight picks the matching font file instead of a synthetic bold. */
export function Text({ style, ...props }) {
  const fw = StyleSheet.flatten(style)?.fontWeight;
  return <RNText {...props} style={[style, { fontFamily: fontFor(fw), fontWeight: 'normal' }]} />;
}
export function TextInput({ style, ...props }) {
  return <RNTextInput placeholderTextColor={colors.muted} {...props} style={[style, { fontFamily: fontFor(400) }]} />;
}

// ---------- layout ----------
export function Screen({ children, wide, scroll = true, style, footer }) {
  const inner = <View style={[s.inner, { maxWidth: wide ? 1120 : 720 }, style]}>{children}</View>;
  return scroll ? (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingBottom: footer ? 0 : 40 }} keyboardShouldPersistTaps="handled">
      {inner}
      {footer}
    </ScrollView>
  ) : (
    <View style={s.screen}>{inner}</View>
  );
}

export const Row = ({ children, style, gap = 8 }) => <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
export const H1 = ({ children, style }) => <Text style={[s.h1, style]} accessibilityRole="header">{children}</Text>;
export const H2 = ({ children, style }) => <Text style={[s.h2, style]} accessibilityRole="header">{children}</Text>;
export const P = ({ children, style, muted, ...rest }) => (
  <Text style={[s.p, muted && { color: colors.muted }, style]} {...rest}>
    {children}
  </Text>
);
export const Divider = ({ style }) => <View style={[s.divider, style]} />;

export function Card({ children, style, onPress }) {
  if (!onPress) return <View style={[s.card, style]}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed, hovered }) => [s.card, (pressed || hovered) && { borderColor: colors.primary }, pressed && s.pressed, style]} accessibilityRole="button">
      {children}
    </Pressable>
  );
}

// ---------- controls ----------
const variants = {
  primary: { bg: colors.primary, fg: '#fff', border: colors.primary },
  accent: { bg: colors.primary, fg: '#fff', border: colors.primary }, // older name for the main action
  ghost: { bg: colors.bg, fg: colors.ink, border: colors.border },
  danger: { bg: colors.danger, fg: '#fff', border: colors.danger },
};

export function Button({ title, onPress, variant = 'primary', disabled, loading, small, style }) {
  const v = variants[variant];
  const off = disabled || loading;
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      style={({ pressed, hovered }) => [
        s.btn,
        small && s.btnSmall,
        off ? s.btnOff : { backgroundColor: v.bg, borderColor: v.border, opacity: hovered && !pressed ? 0.92 : 1 },
        pressed && !off ? s.pressed : null,
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={colors.muted} /> : <Text style={[s.btnText, small && { fontSize: 14 }, { color: off ? colors.muted : v.fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Input({ label, style, onFocus, onBlur, ...props }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput
        style={[s.input, focus && { borderColor: colors.primary }, style]}
        onFocus={(e) => (setFocus(true), onFocus?.(e))}
        onBlur={(e) => (setFocus(false), onBlur?.(e))}
        {...props}
      />
    </View>
  );
}

export const Chip = ({ label, onPress, active, disabled }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityState={{ selected: !!active, disabled: !!disabled }}
    style={({ pressed }) => [s.chip, active && { backgroundColor: colors.primary, borderColor: colors.primary }, pressed && s.pressed, disabled && { opacity: 0.4 }]}
  >
    <Text style={{ color: active ? '#fff' : colors.ink, fontWeight: '500', fontSize: 14, textDecorationLine: disabled ? 'line-through' : 'none' }}>{label}</Text>
  </Pressable>
);

export const Badge = ({ text, color = colors.primary, bg = colors.primarySoft }) => (
  <View style={[s.badge, { backgroundColor: bg }]}>
    <Text style={{ color, fontSize: 12, fontWeight: '600' }}>{text}</Text>
  </View>
);
export const Verified = () => <Badge text="✓ Verified" />;

export const ErrorText = ({ error }) => (error ? <Text style={s.error}>{error.message || String(error)}</Text> : null);
const noticeTone = {
  info: [colors.accentSoft, colors.primary],
  warn: [colors.plumSoft, colors.plum],
  danger: [colors.dangerSoft, colors.danger],
};
export const Notice = ({ children, tone = 'info' }) => (
  <View style={[s.notice, { backgroundColor: noticeTone[tone][0], borderLeftColor: noticeTone[tone][1] }]}>
    <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{children}</Text>
  </View>
);
export const Loading = () => <ActivityIndicator style={{ margin: 24 }} color={colors.primary} />;
export const Progress = ({ value }) => (
  <View style={s.progress}>
    <View style={{ width: `${Math.round(value * 100)}%`, height: '100%', backgroundColor: colors.primary, borderRadius: 2 }} />
  </View>
);

/** Wordmark: a little route (stop, road, stop) before the name. `light` for dark bars. */
export const Logo = ({ size = 28, light }) => {
  const c = light ? '#fff' : colors.primary;
  return (
    <Row gap={8}>
      <Row gap={0}>
        <View style={{ width: size * 0.28, height: size * 0.28, borderRadius: size, backgroundColor: light ? '#fff' : colors.ink }} />
        <View style={{ width: size * 0.5, height: 2, backgroundColor: c }} />
        <View style={{ width: size * 0.28, height: size * 0.28, backgroundColor: colors.plum }} />
      </Row>
      <Text style={{ fontSize: size * 0.72, fontWeight: '700', color: light ? '#fff' : colors.ink, letterSpacing: -0.4 }}>RideSync</Text>
    </Row>
  );
};

/** Outlined button that opens a list of options ([key, text] pairs). Filter mode: shows just the label and is
 *  highlighted once something other than the first option ('All') is picked. `always`: a required choice, always shows it. */
export function Dropdown({ label, options, value, onChange, open, setOpen, always }) {
  const on = !always && value !== options[0][0];
  const current = options.find(([k]) => k === value)?.[1];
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
        <Text style={{ fontSize: 14, fontWeight: '500', color: on ? colors.primary : colors.ink }}>{on || always ? `${label}: ${current ?? 'choose'}` : label}</Text>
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

/** Keyboard for a suggestion list under a text field: Up/Down move the highlight, Enter picks it, Escape closes.
 *  The highlight resets whenever the list changes. Pass onKeyPress to the TextInput; highlight hits[active]. */
export function useSuggestKeys(hits, onPick, onClose) {
  const [sel, setSel] = useState({ list: '', i: -1 });
  const list = hits.join('|');
  const active = sel.list === list ? sel.i : -1;
  const onKeyPress = (e) => {
    const key = e.nativeEvent.key;
    if (!hits.length) return;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      e.preventDefault(); // keep the caret where it is
      const n = hits.length;
      setSel({ list, i: key === 'ArrowDown' ? (active + 1) % n : (active <= 0 ? n : active) - 1 });
    } else if (key === 'Enter' && active >= 0) {
      e.preventDefault(); // pick the town instead of submitting the search
      onPick(hits[active]);
    } else if (key === 'Escape') onClose();
  };
  return { active, onKeyPress };
}

/** Free-text town field with suggestions from the BFF town list. */
export function TownInput({ label, value, onChange, towns = [], placeholder }) {
  const [open, setOpen] = useState(false);
  const q = value.trim().toLowerCase();
  const hits = open && q ? towns.filter((t) => t.toLowerCase().includes(q) && t.toLowerCase() !== q).slice(0, 6) : [];
  const keys = useSuggestKeys(hits, (t) => (onChange(t), setOpen(false)), () => setOpen(false));
  return (
    <View>
      <Input label={label} value={value} placeholder={placeholder} onChangeText={(t) => (onChange(t), setOpen(true))} onKeyPress={keys.onKeyPress} onBlur={() => setTimeout(() => setOpen(false), 200)} />
      {hits.length ? (
        <View style={s.suggestBox}>
          {hits.map((t, i) => (
            <Pressable key={t} onPressIn={() => (onChange(t), setOpen(false))} accessibilityState={{ selected: i === keys.active }} style={({ pressed, hovered }) => [s.suggest, (pressed || hovered || i === keys.active) && { backgroundColor: colors.accentSoft }]}>
              <Text style={{ fontSize: 15 }}>{t}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

// ---------- trip pieces ----------
/** Vertical timeline: [{time, name, sub}]. Ends are filled stops, the middle ones small. */
export function Timeline({ points }) {
  return (
    <View>
      {points.map((p, i) => {
        const end = i === 0 || i === points.length - 1;
        return (
          <View key={`${p.name}-${i}`} style={{ flexDirection: 'row', minHeight: i === points.length - 1 ? 0 : 44 }}>
            <Text style={{ width: 52, fontWeight: '600', color: colors.text }}>{p.time ? time(p.time) : ''}</Text>
            <View style={{ width: 18, alignItems: 'center' }}>
              <View style={[s.dot, end ? s.dotEnd : null]} />
              {i < points.length - 1 ? <View style={s.line} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: 12 }}>
              <Text style={{ fontWeight: end ? '600' : '500', color: colors.text, fontSize: 15 }}>{p.name}</Text>
              {p.sub ? <Text style={{ color: colors.muted, fontSize: 13 }}>{p.sub}</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const luggageLabel = { none: 'No luggage', small: 'Small bags', medium: 'Medium bags', large: 'Large bags' };
export const Luggage = ({ size }) => <Text style={{ color: colors.muted, fontSize: 13 }}>{luggageLabel[size] || luggageLabel.small}</Text>;

export const Avatar = ({ name = '?', size = 32 }) => (
  <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ fontWeight: '600', color: colors.primary, fontSize: size * 0.42 }}>{name[0]?.toUpperCase()}</Text>
  </View>
);

/** Seats left in road yellow: the one thing on a ticket that changes while you look. */
export const SeatsLeft = ({ n }) => (
  <View style={{ backgroundColor: colors.plumSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
    <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: colors.plumDeep }}>{n} seat{n === 1 ? '' : 's'} left</Text>
  </View>
);

/** Search result as a ticket: route on the left, a perforated edge, fare and seats on the stub. */
export function TripCard({ ride, onPress }) {
  const narrow = useWindowDimensions().width < 600;
  const big = { fontSize: 20, fontWeight: '700' };
  const end = (t, name, right) => (
    <View style={{ flexShrink: 1, alignItems: right ? 'flex-end' : 'flex-start' }}>
      <Text style={big}>{time(t)}</Text>
      <Text style={{ color: colors.muted, fontSize: 14, textAlign: right ? 'right' : 'left' }} numberOfLines={2}>{name}</Text>
    </View>
  );
  const route = narrow ? (
    <View style={{ gap: 2 }}>
      {[ride.pickup, ride.drop].map((p, i) => (
        <Row key={i} gap={10} style={{ alignItems: 'baseline' }}>
          <Text style={[big, { width: 58 }]}>{time(p.time)}</Text>
          <Text style={{ flex: 1, fontSize: 15 }} numberOfLines={1}>{p.name}</Text>
        </Row>
      ))}
      <Text style={{ color: colors.muted, fontSize: 13, marginLeft: 68 }}>{duration(ride.pickup.time, ride.drop.time)}</Text>
    </View>
  ) : (
    <Row gap={12} style={{ alignItems: 'flex-start' }}>
      {end(ride.pickup.time, ride.pickup.name)}
      <View style={{ flex: 1, minWidth: 40, alignItems: 'center', paddingTop: 8 }}>
        <Row gap={0} style={{ width: '100%' }}>
          <View style={[s.dot, s.dotEnd, { marginTop: 0 }]} />
          <View style={{ flex: 1, height: 2, backgroundColor: colors.primary }} />
          <View style={[s.dot, s.dotEnd, { marginTop: 0 }]} />
        </Row>
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>{duration(ride.pickup.time, ride.drop.time)}</Text>
      </View>
      {end(ride.drop.time, ride.drop.name, true)}
    </Row>
  );
  return (
    <Card onPress={onPress} style={{ padding: 0, flexDirection: 'row', overflow: 'hidden' }}>
      <View style={{ flex: 1, padding: 16, gap: 14 }}>
        {route}
        <Row style={{ flexWrap: 'wrap' }}>
          <Avatar name={ride.driver.name} size={28} />
          <Text style={{ fontWeight: '500' }}>{ride.driver.name}</Text>
          {ride.driver.rating ? <Text style={{ color: colors.muted }}>★ {ride.driver.rating}</Text> : null}
          {ride.driver.verified ? <Verified /> : null}
          <Luggage size={ride.luggageCapacity} />
        </Row>
      </View>
      <View style={s.perforation} />
      <View style={{ width: narrow ? 100 : 120, padding: 16, paddingLeft: 12, alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
        <Text style={{ fontSize: 22, fontWeight: '700' }}>{money(ride.pricePerSeat)}</Text>
        <SeatsLeft n={ride.seatsLeft} />
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgSoft },
  inner: { width: '100%', alignSelf: 'center', padding: 20, gap: 16 },
  h1: { fontSize: 30, lineHeight: 36, fontWeight: '700', color: colors.ink, letterSpacing: -0.6 },
  h2: { fontSize: 19, lineHeight: 25, fontWeight: '600', color: colors.ink },
  p: { fontSize: 16, color: colors.text, lineHeight: 24 },
  label: { fontSize: 14, fontWeight: '500', color: colors.muted },
  card: { backgroundColor: colors.bg, borderRadius: radius, padding: 16, borderWidth: 1, borderColor: colors.border },
  btn: { minHeight: 48, borderRadius: 8, borderWidth: 1, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.98 }] },
  btnOff: { backgroundColor: colors.field, borderColor: colors.field },
  btnSmall: { minHeight: 44, paddingHorizontal: 14 },
  btnText: { fontSize: 16, fontWeight: '600' },
  input: { minHeight: 48, borderRadius: 8, borderWidth: 2, borderColor: colors.field, backgroundColor: colors.field, paddingHorizontal: 14, fontSize: 16, color: colors.text },
  chip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: colors.field, backgroundColor: colors.field },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  error: { color: colors.danger, fontSize: 14 },
  notice: { padding: 12, borderRadius: 8, borderLeftWidth: 3 },
  progress: { height: 4, backgroundColor: colors.border, borderRadius: 2, overflow: 'hidden' },
  suggestBox: { marginTop: 4, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden' },
  suggest: { paddingVertical: 12, paddingHorizontal: 14 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border, marginTop: 6 },
  dotEnd: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.bg, borderWidth: 2, borderColor: colors.primary },
  line: { flex: 1, width: 2, backgroundColor: colors.primarySoft, marginVertical: 2 },
  divider: { height: 1, backgroundColor: colors.border },
  perforation: { width: 0, borderLeftWidth: 1, borderStyle: 'dashed', borderColor: colors.border, marginVertical: 10 },
});
