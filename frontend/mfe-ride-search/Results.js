import { useCallback, useState } from 'react';
import { api, useLoad, useSession, useSocketEvent, Screen, H2, P, Row, Chip, Badge, Button, TripCard, Loading, ErrorText, Notice, day, colors } from '@ridesync/shared';

const LUGGAGE_RANK = { small: 1, medium: 2, large: 3 };

export default function Results({ nav, params }) {
  const { socket } = useSession();
  const { data, error, loading, setData } = useLoad(
    () => api('/rides/search', { query: params, withHeaders: true }).then(({ data: rides, headers }) => ({ rides, cache: headers.get('X-Cache'), ms: headers.get('X-Search-Ms') })),
    [params.from, params.to, params.date, params.seats],
  );
  const [sort, setSort] = useState('time');
  const [bigLuggage, setBigLuggage] = useState(false);

  // Live seat counts (CDC on rides.seats_left -> Socket.io)
  useSocketEvent(
    socket,
    'seats',
    useCallback((u) => setData((d) => d && { ...d, rides: d.rides.map((r) => (r.id === u.rideId ? { ...r, seatsLeft: u.seatsLeft } : r)) }), [setData]),
  );

  let rides = data?.rides || [];
  if (bigLuggage) rides = rides.filter((r) => LUGGAGE_RANK[r.luggageCapacity] >= 2);
  rides = [...rides].sort((a, b) => (sort === 'price' ? a.pricePerSeat - b.pricePerSeat : new Date(a.pickup.time) - new Date(b.pickup.time)));

  return (
    <Screen>
      <H2>
        {params.from} → {params.to}
      </H2>
      <Row style={{ flexWrap: 'wrap' }}>
        <P muted>{params.date ? day(params.date) : 'Any day'} · {params.seats} passenger{params.seats > 1 ? 's' : ''}</P>
        {data ? <Badge text={`cache ${data.cache} · ${data.ms} ms`} color={data.cache === 'HIT' ? colors.success : colors.muted} bg={colors.bgSoft} /> : null}
      </Row>
      <Row style={{ flexWrap: 'wrap' }}>
        <Chip label="Earliest departure" active={sort === 'time'} onPress={() => setSort('time')} />
        <Chip label="Lowest price" active={sort === 'price'} onPress={() => setSort('price')} />
        <Chip label="Verified only" active />
        <Chip label="🧳 Medium+ luggage" active={bigLuggage} onPress={() => setBigLuggage(!bigLuggage)} />
      </Row>
      {loading && !data ? <Loading /> : null}
      <ErrorText error={error} />
      {data && !rides.length ? (
        <>
          <Notice tone="warn">No direct rides for this trip yet. Our AI assistant can look for two rides that connect at a town on the way.</Notice>
          <Button title="✨ Find connecting rides" onPress={() => nav.go('assistant', { prompt: `Find me a ride from ${params.from} to ${params.to}${params.date ? ` on ${params.date}` : ''}` })} />
        </>
      ) : null}
      {rides.map((r) => (
        <TripCard key={r.id} ride={r} onPress={() => nav.go('ride', { id: r.id, pickup: r.pickup.name, drop: r.drop.name, seats: params.seats })} />
      ))}
    </Screen>
  );
}
