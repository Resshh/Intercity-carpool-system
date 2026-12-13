import { Pressable, View } from 'react-native';
import { api, useLoad, useSession, Screen, Text, colors } from '@ridesync/shared';
import { Hero, RouteCards, Features, Footer, useWide } from './SearchHero';

export default function SearchHome({ nav }) {
  const { me } = useSession();
  const wide = useWide();
  const towns = useLoad(() => api('/towns'), []).data || [];
  const driver = me?.driver?.status === 'verified';

  const search = (q) => nav.go('results', q);

  return (
    <Screen wide style={{ gap: 88, paddingTop: wide ? 56 : 28 }} footer={<Footer />}>
      <View style={{ gap: 20 }}>
        <Hero towns={towns} onSearch={search} {...(me ? { title: `Where to, ${me.name.split(' ')[0]}?` } : { title: 'Share a ride to your next town', sub: 'Book a seat in a car already making the trip, and pay only for the kilometres you share.' })} />
        <Pressable onPress={() => nav.go('assistant')} accessibilityRole="link" style={({ hovered }) => ({ alignSelf: 'flex-start', paddingVertical: 6, opacity: hovered ? 0.7 : 1 })}>
          <Text style={{ fontSize: 15, fontWeight: '500', color: colors.plumDeep, textDecorationLine: 'underline' }}>Not sure of the route? Ask the trip assistant</Text>
        </Pressable>
      </View>
      <RouteCards onPick={search} />
      <Features onOffer={() => nav.tab('publish')} offerLabel={driver ? 'Offer a ride' : me ? 'Get verified to drive' : 'Sign up to drive'} />
    </Screen>
  );
}
