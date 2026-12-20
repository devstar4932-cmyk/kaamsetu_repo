export const COLORS = {
  primary: '#003A3E',
  onPrimary: '#FFFFFF',
  primaryContainer: '#0F5257',
  primaryTint: 'rgba(0, 58, 62, 0.10)',

  secondary: '#904D00',
  onSecondary: '#FFFFFF',

  surface: '#F7FAFA',
  surfaceLowest: '#FFFFFF',
  surfaceLow: '#F1F4F4',
  surfaceContainer: '#EBEEEE',
  onSurface: '#181C1D',
  onSurfaceVariant: '#404849',
  outlineVariant: '#BFC8C9',

  successContainer: '#DCFCE7',
  onSuccessContainer: '#14532D',

  warning: '#92400E',
  warningContainer: '#FEF3C7',
  onWarningContainer: '#78350F',

  error: '#BA1A1A',
  errorContainer: '#FFDAD6',
  onErrorContainer: '#93000A',
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  card: 18,
  xl: 20,
  pill: 9999,
  full: 9999,
} as const;

export const RADIUS = RADII;
