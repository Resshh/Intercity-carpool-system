// "Sunlit" tactile theme: cream background, ink-bordered cards with hard offset shadows,
// tangerine for primary actions, lime for highlights and active states.
export const colors = {
  primary: '#C2410C', // tangerine-rust: buttons, links (white text passes AA contrast)
  primaryDark: '#9A3412',
  primarySoft: '#FFEDD5',
  tangerine: '#F97316', // decorative fills
  accent: '#A3E635', // lime: active chips, highlights (ink text on top)
  accentSoft: '#ECFCCB',
  ink: '#1C1917', // borders + hard shadows
  text: '#1C1917',
  muted: '#78716C',
  border: '#E7E5E4', // light dividers
  bg: '#FFFFFF',
  bgSoft: '#FFF7ED', // cream page background
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  success: '#4D7C0F',
};

export const radius = 18;
/** Hard offset "sticker" shadow (boxShadow works on web and the new RN architecture). */
export const shadow = { boxShadow: `4px 4px 0px ${colors.ink}` };
export const shadowSm = { boxShadow: `2px 2px 0px ${colors.ink}` };
export const inked = { borderWidth: 2, borderColor: colors.ink };

export const TAGLINE = 'Share the Ride. Split the Cost.';
export const SUBLINE = 'Verified intercity carpools across Kerala and beyond';
