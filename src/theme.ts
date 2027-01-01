/** The agreed look: variant D of the UI prototype. */
export const colors = {
  ink: '#1b2540',
  mute: '#5b6681',
  line: '#d9e1ec',
  background: '#eef3f9',
  card: '#ffffff',
  sun: '#ffc21a',
  leaf: '#12694f',
  leafBackground: '#dff2ea',
  red: '#b3261e',
} as const;

export const categoryColors = {
  Study: '#2f6fde',
  Sports: '#d9480f',
  Esports: '#7a3fc4',
  Trips: '#0b7f8a',
  'Events & Screenings': '#c2255c',
  Shopping: '#8a6100',
  Business: '#12694f',
} as const;

export type Category = keyof typeof categoryColors;

/** Each weight is its own font file, so choose a font here, never a fontWeight. */
export const fonts = {
  heading: 'BricolageGrotesque_700Bold',
  body: 'Figtree_400Regular',
  bodyMedium: 'Figtree_500Medium',
  bodySemiBold: 'Figtree_600SemiBold',
  bodyBold: 'Figtree_700Bold',
} as const;
