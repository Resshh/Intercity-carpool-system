import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api, useLoad, useSession, Screen, P, Card, Chip, Row, H2, colors, shadow } from '@ridesync/shared';
import { Hero, SearchBar, Features } from './SearchHero';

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
  const [, rerender] = useState(0);

  const search = (q) => {
    if (!recent.some((r) => r.from === q.from && r.to === q.to)) recent.unshift(q), recent.splice(4);
    rerender((n) => n + 1);
    nav.go('results', q);
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen wide style={{ gap: 24, paddingTop: 24 }}>
        <Hero title={`Hi ${me.name.split(' ')[0]},\nwhere to next?`} />
        <SearchBar towns={towns} onSearch={search} />

        {recent.length ? (
          <View style={{ gap: 8 }}>
            <H2>Recent searches</H2>
            <Row style={{ flexWrap: 'wrap' }}>
              {recent.map((r) => <Chip key={`${r.from}-${r.to}`} label={`🕘 ${r.from} → ${r.to}`} onPress={() => nav.go('results', r)} />)}
            </Row>
          </View>
        ) : null}

        <View style={{ gap: 8 }}>
          <H2>Popular routes</H2>
          <Row style={{ flexWrap: 'wrap' }}>
            {POPULAR.map(([from, to]) => <Chip key={from + to} label={`${from} → ${to}`} onPress={() => search({ from, to, date: '', seats: 1 })} />)}
          </Row>
        </View>

        <Features />

        <Card onPress={() => nav.tab('publish')} style={{ backgroundColor: colors.accent }}>
          <H2>Driving somewhere?</H2>
          <P>{me?.driver?.status === 'verified' ? 'Offer your empty seats and split fuel & tolls fairly.' : 'Get verified once, then offer your empty seats.'}</P>
        </Card>
      </Screen>

      <Pressable
        onPress={() => nav.go('assistant')}
        accessibilityRole="button"
        accessibilityLabel="Open AI trip assistant"
        style={{ position: 'absolute', right: 20, bottom: 20, backgroundColor: colors.primary, borderRadius: 28, paddingHorizontal: 18, height: 56, justifyContent: 'center', borderWidth: 2, borderColor: colors.ink, ...shadow }}
      >
        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>✨ Ask AI</Text>
      </Pressable>
    </View>
  );
}
