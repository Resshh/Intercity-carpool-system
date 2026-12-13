// Imperial Blue + Dusty Plum on white, in the layout language of big ride-hailing sites:
// a dark top bar, filled grey fields, black-weight headlines, solid dark buttons.
export const colors = {
  primary: '#071D49', // Imperial Blue (Pantone 2768 C): top bar, buttons, route lines
  primaryDark: '#04122E',
  primarySoft: '#E7EAF2', // selected chips, badges
  plum: '#A27F9B', // Dusty Plum: highlights, your stops on the map
  plumDeep: '#6E4F69', // plum text on light plum (passes AA)
  plumSoft: '#F3ECF1',
  accent: '#F3ECF1', // selected / active background
  accentSoft: '#F6F3F6',
  road: '#A27F9B', // older name: seats left, fares, your stops
  roadSoft: '#F3ECF1',
  ink: '#0E1220',
  text: '#0E1220',
  muted: '#5E5A66',
  field: '#F2F0F3', // filled input background
  border: '#E4DFE3',
  bg: '#FFFFFF',
  bgSoft: '#FFFFFF', // pages are white
  danger: '#B42318',
  dangerSoft: '#FDECEA',
  success: '#1F6B45',
};

export const radius = 12;
// Kept as empty tokens so older imports still work; the design uses borders, not shadows.
export const shadow = {};
export const shadowSm = {};
export const inked = { borderWidth: 1, borderColor: colors.border };

// Schibsted Grotesk, one file per weight (Android can't synthesise weights for custom fonts).
export const FONTS = {
  400: 'SchibstedGrotesk_400Regular',
  500: 'SchibstedGrotesk_500Medium',
  600: 'SchibstedGrotesk_600SemiBold',
  700: 'SchibstedGrotesk_700Bold',
};
export const fontFor = (weight) => {
  const w = weight === 'bold' ? 700 : Number(weight) || 400;
  return FONTS[w >= 700 ? 700 : w >= 600 ? 600 : w >= 500 ? 500 : 400];
};

export const TAGLINE = 'Seats in cars already making the trip.';
export const SUBLINE = 'Verified intercity carpools across Kerala and beyond';
