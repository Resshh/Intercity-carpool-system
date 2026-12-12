// MFE: Trip Tracker — owned by the Trust & Safety team.
// Your rides, live trip map, share link, SOS, arrived-safely check-in, reviews, public family tracking page.
import YourRides from './YourRides';
import LiveTrip from './LiveTrip';
import TrackPublic from './TrackPublic';

export const screens = {
  rides: { component: YourRides, title: 'Your rides' },
  live: { component: LiveTrip, title: 'Live trip', scroll: false },
};

export { TrackPublic };
