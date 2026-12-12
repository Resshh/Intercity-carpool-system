import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api, useLoad, useSession, Screen, H1, P, Card, Button, Chip, Row, Input, TownInput, H2, colors, shadow, TAGLINE, SUBLINE, isoDate } from '@ridesync/shared';

const POPULAR = [
  ['Thiruvananthapuram', 'Pathanamthitta'],
  ['Thiruvananthapuram', 'Kochi'],
  ['Kochi', 'Kozhikode'],
  ['Kochi', 'Bengaluru'],
  ['Thiruvananthapuram', 'Chennai'],
  ['Thiruvananthapuram', 'Adoor'],
];
const recent = []; // ponytail: in-memory recent searches for this session; persist if users ask

export default function SearchHome({ nav }) {
  const { me } = useSession();
  const towns = useLoad(() => api('/towns'), []).data || [];
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [date, setDate] = useState('');
  const [seats, setSeats] = useState(1);

  const search = (f = from, t = to) => {
    if (!f.trim() || !t.trim()) return;
    const q = { from: f.trim(), to: t.trim(), date, seats };
    if (!recent.some((r) => r.from === q.from && r.to === q.to)) recent.unshift(q), recent.splice(4);
    nav.go('results', q);
  };
  const today = isoDate(new Date()), tomorrow = isoDate(Date.now() + 86400000);

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <View style={{ paddingTop: 12, gap: 4 }}>
          <H1 style={{ fontSize: 32 }}>{TAGLINE}</H1>
          <P muted>{SUBLINE}</P>
        </View>
        <Card style={{ gap: 12 }}>
          <TownInput label="Leaving from" placeholder="e.g. Thiruvananthapuram" value={from} onChange={setFrom} towns={towns} />
          <TownInput label="Going to" placeholder="e.g. Pathanamthitta" value={to} onChange={setTo} towns={towns} />
          <Input label="Date (optional)" placeholder="YYYY-MM-DD" value={date} onChangeText={setDate} />
          <Row style={{ flexWrap: 'wrap' }}>
            <Chip label="Any day" active={!date} onPress={() => setDate('')} />
            <Chip label="Today" active={date === today} onPress={() => setDate(today)} />
            <Chip label="Tomorrow" active={date === tomorrow} onPress={() => setDate(tomorrow)} />
          </Row>
          <Row>
            <Text style={{ flex: 1, fontSize: 16, fontWeight: '600' }}>👤 {seats} passenger{seats > 1 ? 's' : ''}</Text>
            <Button small variant="ghost" title="−" onPress={() => setSeats(Math.max(1, seats - 1))} />
            <Button small variant="ghost" title="+" onPress={() => setSeats(Math.min(6, seats + 1))} />
          </Row>
          <Button variant="accent" title="Search" onPress={() => search()} disabled={!from.trim() || !to.trim()} />
        </Card>

        {recent.length ? (
          <>
            <H2>Recent searches</H2>
            <Row style={{ flexWrap: 'wrap' }}>
              {recent.map((r) => (
                <Chip key={`${r.from}-${r.to}`} label={`🕘 ${r.from} → ${r.to}`} onPress={() => nav.go('results', r)} />
              ))}
            </Row>
          </>
        ) : null}

        <H2>Popular routes</H2>
        <Row style={{ flexWrap: 'wrap' }}>
          {POPULAR.map(([f, t]) => (
            <Chip key={f + t} label={`${f} → ${t}`} onPress={() => (setFrom(f), setTo(t), search(f, t))} />
          ))}
        </Row>

        <Card onPress={() => nav.tab('publish')} style={{ backgroundColor: colors.primarySoft }}>
          <H2>Driving somewhere?</H2>
          <P>{me?.driver?.status === 'verified' ? 'Offer your empty seats and split fuel & tolls fairly.' : 'Get verified once, then offer your empty seats.'}</P>
        </Card>
      </Screen>

      <Pressable
        onPress={() => nav.go('assistant')}
        accessibilityRole="button"
        accessibilityLabel="Open AI trip assistant"
        style={{ position: 'absolute', right: 20, bottom: 20, backgroundColor: colors.primary, borderRadius: 28, paddingHorizontal: 18, height: 56, justifyContent: 'center', ...shadow }}
      >
        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>✨ Ask AI</Text>
      </Pressable>
    </View>
  );
}
