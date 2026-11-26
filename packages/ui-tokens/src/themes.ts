export type ThemeMode = 'night' | 'day';
export type ProductSurface = 'consumer' | 'overwatch';

export interface FlareSemanticTheme {
  readonly id: string;
  readonly mode: ThemeMode;
  readonly surface: ProductSurface;
  readonly colors: {
    readonly canvasBase: string;
    readonly surface0: string;
    readonly surface1: string;
    readonly surface2: string;
    readonly borderSubtle: string;
    readonly borderStrong: string;
    readonly textPrimary: string;
    readonly textSecondary: string;
    readonly textTertiary: string;
    readonly accentPrimary: string;
    readonly accentPrimaryForeground: string;
    readonly accentTelemetry: string;
    readonly accentShowdown: string;
    readonly accentShowdownForeground: string;
    readonly statusSafe: string;
    readonly statusWarning: string;
    readonly statusDanger: string;
  };
  readonly elevation: {
    readonly cardShadowCss: string;
    readonly modalShadowCss: string;
  };
}

export const OBSIDIAN_CARBON_NIGHT: FlareSemanticTheme = {
  id: 'obsidian-carbon-night',
  mode: 'night',
  surface: 'consumer',
  colors: {
    canvasBase: '#07090E',
    surface0: '#0B0E16',
    surface1: '#111622',
    surface2: '#171D2C',
    borderSubtle: 'rgba(255, 255, 255, 0.08)',
    borderStrong: 'rgba(255, 255, 255, 0.16)',
    textPrimary: '#F1F5F9',
    textSecondary: '#94A3B8',
    textTertiary: '#64748B',
    accentPrimary: '#F95A2C',
    accentPrimaryForeground: '#FFFFFF',
    accentTelemetry: '#0EA5E9',
    accentShowdown: '#9333EA',
    accentShowdownForeground: '#FFFFFF',
    statusSafe: '#10B981',
    statusWarning: '#F59E0B',
    statusDanger: '#EF4444',
  },
  elevation: {
    cardShadowCss: '0 1px 0 rgba(255,255,255,0.06) inset, 0 12px 32px rgba(0,0,0,0.45)',
    modalShadowCss: '0 1px 0 rgba(255,255,255,0.09) inset, 0 24px 64px rgba(0,0,0,0.68)',
  },
};

export const ALABASTER_PRECISION_DAY: FlareSemanticTheme = {
  id: 'alabaster-precision-day',
  mode: 'day',
  surface: 'consumer',
  colors: {
    canvasBase: '#F3F5F8',
    surface0: '#FFFFFF',
    surface1: '#F8FAFC',
    surface2: '#EEF2F6',
    borderSubtle: 'rgba(15, 23, 42, 0.09)',
    borderStrong: 'rgba(15, 23, 42, 0.18)',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textTertiary: '#64748B',
    accentPrimary: '#C23B12',
    accentPrimaryForeground: '#FFFFFF',
    accentTelemetry: '#0284C7',
    accentShowdown: '#7E22CE',
    accentShowdownForeground: '#FFFFFF',
    statusSafe: '#059669',
    statusWarning: '#D97706',
    statusDanger: '#DC2626',
  },
  elevation: {
    cardShadowCss: '0 1px 2px rgba(15,23,42,0.04), 0 8px 24px rgba(15,23,42,0.06)',
    modalShadowCss: '0 4px 12px rgba(15,23,42,0.06), 0 24px 48px rgba(15,23,42,0.12)',
  },
};

export const OVERWATCH_TACTICAL_NIGHT: FlareSemanticTheme = {
  id: 'overwatch-tactical-night',
  mode: 'night',
  surface: 'overwatch',
  colors: {
    canvasBase: '#05070B',
    surface0: '#090D14',
    surface1: '#0F1520',
    surface2: '#161E2E',
    borderSubtle: 'rgba(148, 163, 184, 0.12)',
    borderStrong: 'rgba(148, 163, 184, 0.24)',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    textTertiary: '#64748B',
    accentPrimary: '#10B981',
    accentPrimaryForeground: '#05070B',
    accentTelemetry: '#38BDF8',
    accentShowdown: '#A855F7',
    accentShowdownForeground: '#FFFFFF',
    statusSafe: '#10B981',
    statusWarning: '#FBBF24',
    statusDanger: '#F43F5E',
  },
  elevation: {
    cardShadowCss: '0 0 0 1px rgba(148,163,184,0.08), 0 10px 28px rgba(0,0,0,0.52)',
    modalShadowCss: '0 0 0 1px rgba(148,163,184,0.16), 0 24px 56px rgba(0,0,0,0.75)',
  },
};

export const OVERWATCH_TACTICAL_DAY: FlareSemanticTheme = {
  id: 'overwatch-tactical-day',
  mode: 'day',
  surface: 'overwatch',
  colors: {
    canvasBase: '#F1F5F9',
    surface0: '#FFFFFF',
    surface1: '#F8FAFC',
    surface2: '#E2E8F0',
    borderSubtle: 'rgba(15, 23, 42, 0.10)',
    borderStrong: 'rgba(15, 23, 42, 0.20)',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    textTertiary: '#64748B',
    accentPrimary: '#047857',
    accentPrimaryForeground: '#FFFFFF',
    accentTelemetry: '#0369A1',
    accentShowdown: '#6B21A8',
    accentShowdownForeground: '#FFFFFF',
    statusSafe: '#047857',
    statusWarning: '#B45309',
    statusDanger: '#BE123C',
  },
  elevation: {
    cardShadowCss: '0 1px 2px rgba(15,23,42,0.05), 0 6px 18px rgba(15,23,42,0.06)',
    modalShadowCss: '0 8px 28px rgba(15,23,42,0.12)',
  },
};

export function resolveSemanticTheme(
  mode: ThemeMode,
  surface: ProductSurface = 'consumer',
): FlareSemanticTheme {
  if (surface === 'overwatch') {
    return mode === 'night' ? OVERWATCH_TACTICAL_NIGHT : OVERWATCH_TACTICAL_DAY;
  }
  return mode === 'night' ? OBSIDIAN_CARBON_NIGHT : ALABASTER_PRECISION_DAY;
}

export function themeToCssVariables(theme: FlareSemanticTheme): Record<string, string> {
  return {
    '--flare-canvas-base': theme.colors.canvasBase,
    '--flare-surface-0': theme.colors.surface0,
    '--flare-surface-1': theme.colors.surface1,
    '--flare-surface-2': theme.colors.surface2,
    '--flare-border-subtle': theme.colors.borderSubtle,
    '--flare-border-strong': theme.colors.borderStrong,
    '--flare-text-primary': theme.colors.textPrimary,
    '--flare-text-secondary': theme.colors.textSecondary,
    '--flare-text-tertiary': theme.colors.textTertiary,
    '--flare-accent-primary': theme.colors.accentPrimary,
    '--flare-accent-primary-fg': theme.colors.accentPrimaryForeground,
    '--flare-accent-telemetry': theme.colors.accentTelemetry,
    '--flare-accent-showdown': theme.colors.accentShowdown,
    '--flare-accent-showdown-fg': theme.colors.accentShowdownForeground,
    '--flare-status-safe': theme.colors.statusSafe,
    '--flare-status-warning': theme.colors.statusWarning,
    '--flare-status-danger': theme.colors.statusDanger,
    '--flare-shadow-card': theme.elevation.cardShadowCss,
    '--flare-shadow-modal': theme.elevation.modalShadowCss,
  };
}

function channelLuminance(channel8Bit: number): number {
  const srgb = channel8Bit / 255.0;
  return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

export function relativeLuminanceHex(hexColor: string): number {
  const clean = hexColor.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Expected 6-char hex color (#RRGGBB), received ${hexColor}`);
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function wcagContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminanceHex(hexA);
  const l2 = relativeLuminanceHex(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}
