export const FLARE_SPACING_PX = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  section: 48,
} as const;

export const FLARE_RADII_PX = {
  badge: 6,
  control: 10,
  card: 16,
  sheet: 24,
  pill: 9999,
} as const;

export const FLARE_BREAKPOINTS_PX = {
  mobileSm: 360,
  mobileLg: 430,
  tablet: 768,
  desktop: 1024,
  overwatchWide: 1440,
  overwatchUltrawide: 1920,
} as const;

export const FLARE_Z_INDEX = {
  radarCanvas: 1,
  capsuleOverlay: 10,
  floatingDock: 20,
  podDrawer: 30,
  showdownTakeover: 40,
  commandPalette: 50,
  nuclearTwoKeyModal: 60,
  alibiIncomingCall: 100,
} as const;

export const FLARE_TYPOGRAPHY = {
  fontFamilySans: "'Geist', 'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif",
  fontFamilyMono: "'Geist Mono', 'JetBrains Mono', 'SF Mono', monospace",
  scale: {
    captionMono: { fontSizePx: 11, lineHeightPx: 16, letterSpacingEm: 0.02, tabularNums: true },
    bodySm: { fontSizePx: 13, lineHeightPx: 19, letterSpacingEm: 0, tabularNums: false },
    bodyMd: { fontSizePx: 15, lineHeightPx: 22, letterSpacingEm: -0.005, tabularNums: false },
    headingSm: { fontSizePx: 17, lineHeightPx: 24, letterSpacingEm: -0.015, tabularNums: false },
    headingMd: { fontSizePx: 22, lineHeightPx: 28, letterSpacingEm: -0.02, tabularNums: false },
    displayMetric: { fontSizePx: 30, lineHeightPx: 36, letterSpacingEm: -0.025, tabularNums: true },
  },
} as const;

export const FLARE_SPRING_PHYSICS = {
  snappyControl: { mass: 0.8, stiffness: 420, damping: 30 },
  spatialSheet: { mass: 1.0, stiffness: 290, damping: 28 },
  collisionWarp: { mass: 1.1, stiffness: 190, damping: 20 },
} as const;

export interface HapticPatternSpec {
  readonly id: string;
  readonly durationMs: number;
  readonly intensity: number;
  readonly sharpness: number;
  readonly pulses: number;
}

export const FLARE_HAPTIC_PROFILES: Readonly<Record<string, HapticPatternSpec>> = {
  radarSonarTick: { id: 'radarSonarTick', durationMs: 18, intensity: 0.35, sharpness: 0.82, pulses: 1 },
  magneticWarpCharge: { id: 'magneticWarpCharge', durationMs: 240, intensity: 0.78, sharpness: 0.55, pulses: 3 },
  quorumHeartbeat68Bpm: { id: 'quorumHeartbeat68Bpm', durationMs: 882, intensity: 0.68, sharpness: 0.3, pulses: 2 },
  cosmicGlitchSpark: { id: 'cosmicGlitchSpark', durationMs: 140, intensity: 0.9, sharpness: 0.92, pulses: 2 },
  doubleBlindMatch: { id: 'doubleBlindMatch', durationMs: 190, intensity: 0.85, sharpness: 0.75, pulses: 2 },
  showdownGong: { id: 'showdownGong', durationMs: 320, intensity: 0.95, sharpness: 0.45, pulses: 1 },
};
