// MFE: Ride Search — owned by the Rider Experience team.
// Search, results, ride details + booking, offer-a-ride wizard (with AI stop suggester), AI trip assistant.
import SearchHome from './SearchHome';
import Results from './Results';
import RideDetails from './RideDetails';
import OfferRide from './OfferRide';
import Assistant from './Assistant';

export const screens = {
  search: { component: SearchHome, title: 'Find a ride' },
  results: { component: Results, title: 'Rides' },
  ride: { component: RideDetails, title: 'Ride details' },
  publish: { component: OfferRide, title: 'Offer a ride', guard: 'verifiedDriver' },
  assistant: { component: Assistant, title: 'AI trip assistant' },
};

// Also used by the shell's logged-out landing page.
export { Hero, RouteCards, Features, Footer } from './SearchHero';
