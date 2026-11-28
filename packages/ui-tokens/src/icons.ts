export const FLARE_OFFICIAL_LOGO_PATH = 'assets/logo.png';
export const FLARE_OFFICIAL_LOGO_FILENAME = 'Gradient Flame F Logo Emblem.png';
export const FLARE_TALKS_ICON_PATH = 'assets/chat-icon.png';
export const FLARE_TALKS_ICON_WEB_URL = '/chat-icon.png?v=2';

export type IconLibrarySource = 'lucide' | 'phosphor';
export type OpticalIconSize = 14 | 16 | 18 | 20 | 24 | 28;
export type PhosphorWeight = 'regular' | 'bold' | 'fill' | 'duotone';

export interface EnterpriseIconDescriptor {
  readonly semanticId: FlareIconName;
  readonly lucideComponent: string;
  readonly phosphorComponent: string;
  readonly defaultStrokeWidth: 1.5 | 1.75 | 2.0;
  readonly activeWeight: PhosphorWeight;
  readonly description: string;
}

export type FlareIconName =
  | 'flare-emit'
  | 'radar-hex'
  | 'curiosity-locked'
  | 'curiosity-unlocked'
  | 'pod-campfire'
  | 'voice-waveform'
  | 'dual-camera'
  | 'heartbeat-quorum'
  | 'resonate-bolt'
  | 'orbit-concentric'
  | 'open-door-stealth'
  | 'safe-haven-pin'
  | 'alibi-rescue-call'
  | 'cosmic-glitch'
  | 'music-twin'
  | 'reality-vortex'
  | 'showdown-pulse'
  | 'constellation-vault'
  | 'human-attested-shield'
  | 'campus-edu-ring'
  | 'theme-night'
  | 'theme-day'
  | 'overwatch-globe'
  | 'hsge-neural'
  | 'oracle-terminal'
  | 'nuclear-two-key'
  | 'merkle-audit'
  | 'kill-switch'
  | 'talks-chat';

export const FLARE_ICON_REGISTRY: Readonly<Record<FlareIconName, EnterpriseIconDescriptor>> = {
  'flare-emit': {
    semanticId: 'flare-emit',
    lucideComponent: 'Radio',
    phosphorComponent: 'Broadcast',
    defaultStrokeWidth: 1.75,
    activeWeight: 'duotone',
    description: 'Primary multimodal live Flare emission trigger',
  },
  'radar-hex': {
    semanticId: 'radar-hex',
    lucideComponent: 'Hexagon',
    phosphorComponent: 'Polygon',
    defaultStrokeWidth: 1.5,
    activeWeight: 'duotone',
    description: 'Spatial H3 hexagonal neighborhood radar surface',
  },
  'curiosity-locked': {
    semanticId: 'curiosity-locked',
    lucideComponent: 'Lock',
    phosphorComponent: 'LockKey',
    defaultStrokeWidth: 1.75,
    activeWeight: 'regular',
    description: 'Masked nearby pod capsule gated by Mutual Reality check-in',
  },
  'curiosity-unlocked': {
    semanticId: 'curiosity-unlocked',
    lucideComponent: 'LockOpen',
    phosphorComponent: 'LockKeyOpen',
    defaultStrokeWidth: 1.75,
    activeWeight: 'duotone',
    description: 'Unlocked nearby live pod capsule',
  },
  'pod-campfire': {
    semanticId: 'pod-campfire',
    lucideComponent: 'Users',
    phosphorComponent: 'UsersThree',
    defaultStrokeWidth: 1.75,
    activeWeight: 'duotone',
    description: '45-minute synchronous small-group collision pod',
  },
  'voice-waveform': {
    semanticId: 'voice-waveform',
    lucideComponent: 'AudioLines',
    phosphorComponent: 'Waveform',
    defaultStrokeWidth: 1.75,
    activeWeight: 'bold',
    description: 'Live acoustic voice capture and spatial audio indicator',
  },
  'dual-camera': {
    semanticId: 'dual-camera',
    lucideComponent: 'Camera',
    phosphorComponent: 'Aperture',
    defaultStrokeWidth: 1.75,
    activeWeight: 'duotone',
    description: 'Zero-gallery hardware-attested dual-lens camera capture',
  },
  'heartbeat-quorum': {
    semanticId: 'heartbeat-quorum',
    lucideComponent: 'HeartPulse',
    phosphorComponent: 'Heartbeat',
    defaultStrokeWidth: 1.75,
    activeWeight: 'fill',
    description: 'Sub-40ms haptic pulse sync and +15m quorum TTL lock',
  },
  'resonate-bolt': {
    semanticId: 'resonate-bolt',
    lucideComponent: 'Zap',
    phosphorComponent: 'Lightning',
    defaultStrokeWidth: 1.75,
    activeWeight: 'fill',
    description: 'Double-blind zero-rejection mutual resonance action',
  },
  'orbit-concentric': {
    semanticId: 'orbit-concentric',
    lucideComponent: 'Orbit',
    phosphorComponent: 'Planet',
    defaultStrokeWidth: 1.5,
    activeWeight: 'duotone',
    description: 'Zero-clout concentric Outer & Inner Orbit social graph',
  },
  'open-door-stealth': {
    semanticId: 'open-door-stealth',
    lucideComponent: 'DoorOpen',
    phosphorComponent: 'DoorOpen',
    defaultStrokeWidth: 1.75,
    activeWeight: 'duotone',
    description: 'Cryptographic double-blind spontaneous hangout beacon',
  },
  'safe-haven-pin': {
    semanticId: 'safe-haven-pin',
    lucideComponent: 'MapPinCheck',
    phosphorComponent: 'MapPinLine',
    defaultStrokeWidth: 1.75,
    activeWeight: 'duotone',
    description: 'Isochrone midpoint verified partner Third-Place venue',
  },
  'alibi-rescue-call': {
    semanticId: 'alibi-rescue-call',
    lucideComponent: 'PhoneIncoming',
    phosphorComponent: 'PhoneIncoming',
    defaultStrokeWidth: 1.75,
    activeWeight: 'fill',
    description: 'Discreet CallKit incoming Alibi Guardian rescue call',
  },
  'cosmic-glitch': {
    semanticId: 'cosmic-glitch',
    lucideComponent: 'Sparkles',
    phosphorComponent: 'Sparkle',
    defaultStrokeWidth: 1.75,
    activeWeight: 'fill',
    description: 'Verified physical path-crossing serendipity alert',
  },
  'music-twin': {
    semanticId: 'music-twin',
    lucideComponent: 'Disc3',
    phosphorComponent: 'VinylRecord',
    defaultStrokeWidth: 1.5,
    activeWeight: 'duotone',
    description: 'Real-time soundtrack timestamp synchronicity match',
  },
  'reality-vortex': {
    semanticId: 'reality-vortex',
    lucideComponent: 'Radar',
    phosphorComponent: 'Broadcast',
    defaultStrokeWidth: 1.75,
    activeWeight: 'bold',
    description: '5+ attested live cameras cluster anomaly beacon',
  },
  'showdown-pulse': {
    semanticId: 'showdown-pulse',
    lucideComponent: 'Activity',
    phosphorComponent: 'Pulse',
    defaultStrokeWidth: 1.75,
    activeWeight: 'bold',
    description: '9:09 PM synchronized metro cultural showdown',
  },
  'constellation-vault': {
    semanticId: 'constellation-vault',
    lucideComponent: 'Star',
    phosphorComponent: 'ShootingStar',
    defaultStrokeWidth: 1.5,
    activeWeight: 'duotone',
    description: 'AES-256-GCM envelope-encrypted personal memory vault',
  },
  'human-attested-shield': {
    semanticId: 'human-attested-shield',
    lucideComponent: 'ShieldCheck',
    phosphorComponent: 'ShieldCheck',
    defaultStrokeWidth: 1.75,
    activeWeight: 'duotone',
    description: 'Secure Enclave / Play Integrity attested live human proof',
  },
  'campus-edu-ring': {
    semanticId: 'campus-edu-ring',
    lucideComponent: 'GraduationCap',
    phosphorComponent: 'GraduationCap',
    defaultStrokeWidth: 1.75,
    activeWeight: 'duotone',
    description: 'Verified North American .edu / .ca university campus ring',
  },
  'theme-night': {
    semanticId: 'theme-night',
    lucideComponent: 'Moon',
    phosphorComponent: 'MoonStars',
    defaultStrokeWidth: 1.75,
    activeWeight: 'duotone',
    description: 'Obsidian Carbon Night mode indicator',
  },
  'theme-day': {
    semanticId: 'theme-day',
    lucideComponent: 'Sun',
    phosphorComponent: 'Sun',
    defaultStrokeWidth: 1.75,
    activeWeight: 'duotone',
    description: 'Alabaster Precision Day mode indicator',
  },
  'overwatch-globe': {
    semanticId: 'overwatch-globe',
    lucideComponent: 'Globe',
    phosphorComponent: 'GlobeHemisphereWest',
    defaultStrokeWidth: 1.5,
    activeWeight: 'duotone',
    description: 'Sovereign Overwatch 3D planetary digital twin',
  },
  'hsge-neural': {
    semanticId: 'hsge-neural',
    lucideComponent: 'Network',
    phosphorComponent: 'Graph',
    defaultStrokeWidth: 1.5,
    activeWeight: 'duotone',
    description: 'HSGE-OMEGA hypergraph algorithm inspector & war-room',
  },
  'oracle-terminal': {
    semanticId: 'oracle-terminal',
    lucideComponent: 'Terminal',
    phosphorComponent: 'TerminalWindow',
    defaultStrokeWidth: 1.75,
    activeWeight: 'duotone',
    description: 'ORACLE natural-language executive AI co-pilot',
  },
  'nuclear-two-key': {
    semanticId: 'nuclear-two-key',
    lucideComponent: 'KeyRound',
    phosphorComponent: 'Keyhole',
    defaultStrokeWidth: 1.75,
    activeWeight: 'fill',
    description: 'Dual-Passkey Two-Key Nuclear authorization protocol',
  },
  'merkle-audit': {
    semanticId: 'merkle-audit',
    lucideComponent: 'FileCheck2',
    phosphorComponent: 'SealCheck',
    defaultStrokeWidth: 1.75,
    activeWeight: 'duotone',
    description: 'Tamper-evident SHA-256 Merkle hash-chained audit log',
  },
  'kill-switch': {
    semanticId: 'kill-switch',
    lucideComponent: 'PowerOff',
    phosphorComponent: 'Power',
    defaultStrokeWidth: 2.0,
    activeWeight: 'bold',
    description: 'SRE regional or feature-level emergency circuit breaker',
  },
  'talks-chat': {
    semanticId: 'talks-chat',
    lucideComponent: 'MessageCircle',
    phosphorComponent: 'ChatCircleText',
    defaultStrokeWidth: 1.75,
    activeWeight: 'fill',
    description: 'Sovereign Talks direct messaging inbox and encrypted chat bubble',
  },
};

export function getEnterpriseIconSpec(name: FlareIconName): EnterpriseIconDescriptor {
  return FLARE_ICON_REGISTRY[name];
}

/**
 * Official FLARE Sovereign Brand Identity Logo
 * Industry-level geometric flame spark with kinetic aerodynamic curvature.
 */
export const FLARE_BRAND_LOGO_PATH =
  'M12 2C11.3 4.6 9.6 6.8 7.7 8.7C5.8 10.6 4.5 13 4.5 16C4.5 20.1 7.9 23 12 23C16.1 23 19.5 20.1 19.5 16C19.5 12.4 17.5 9.7 15.7 7.7C14.9 6.7 14.3 5.4 14.1 4.2C13.2 5.9 11.9 7.4 11.9 9.3C11.9 10.9 12.8 12.1 12.8 13.5C12.8 14.6 11.9 15.5 10.8 15.5C9.8 15.5 9 14.6 9 13.5C9 10.8 11.1 8.2 12 2Z';

export function renderFlareBrandLogoSvg(size = 20, className = 'brand-logo-svg'): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" class="${className}" xmlns="http://www.w3.org/2000/svg" aria-label="Flare Logo"><path d="${FLARE_BRAND_LOGO_PATH}" fill="currentColor"/></svg>`;
}

export interface IconRenderBindingProps {
  readonly name: FlareIconName;
  readonly size?: OpticalIconSize;
  readonly active?: boolean;
  readonly library?: IconLibrarySource;
  readonly color?: string;
}

export interface ResolvedIconRenderPlan {
  readonly library: IconLibrarySource;
  readonly componentName: string;
  readonly size: OpticalIconSize;
  readonly strokeWidth: 1.5 | 1.75 | 2.0;
  readonly phosphorWeight: PhosphorWeight;
  readonly ariaLabel: string;
}

export interface TalksCustomIconTintPlan {
  readonly assetPath: string;
  readonly webMaskUrl: string;
  readonly renderMode: 'template-alpha-mask';
  readonly tintColor: string;
  readonly sizeDp: OpticalIconSize;
}

/**
 * Resolves dynamic template-alpha tinting for the custom Talks PNG asset (massage_icon.png)
 * across React Native (<Image style={{ tintColor }} />) and Web (CSS mask-image + currentColor).
 */
export function resolveTalksCustomIconTint(options: {
  readonly theme: 'day' | 'night';
  readonly active?: boolean;
  readonly onPrimaryButton?: boolean;
  readonly size?: OpticalIconSize;
}): TalksCustomIconTintPlan {
  let tintColor: string;
  if (options.onPrimaryButton) {
    tintColor = '#FFFFFF';
  } else if (options.active) {
    tintColor = options.theme === 'night' ? '#F02E7A' : '#EC297B';
  } else {
    tintColor = options.theme === 'night' ? '#94A3B8' : '#64748B';
  }
  return {
    assetPath: FLARE_TALKS_ICON_PATH,
    webMaskUrl: FLARE_TALKS_ICON_WEB_URL,
    renderMode: 'template-alpha-mask',
    tintColor,
    sizeDp: options.size ?? 18,
  };
}

/**
 * Resolves exact component props for unified <FlareIcon /> wrappers in React (Next.js)
 * and React Native (Expo), switching cleanly between Lucide stroke icons and Phosphor active weights.
 */
export function resolveFlareIconRenderPlan(
  props: IconRenderBindingProps,
): ResolvedIconRenderPlan {
  const spec = FLARE_ICON_REGISTRY[props.name];
  const library = props.library ?? (props.active ? 'phosphor' : 'lucide');
  return {
    library,
    componentName: library === 'lucide' ? spec.lucideComponent : spec.phosphorComponent,
    size: props.size ?? 18,
    strokeWidth: spec.defaultStrokeWidth,
    phosphorWeight: props.active ? spec.activeWeight : 'regular',
    ariaLabel: spec.description,
  };
}
