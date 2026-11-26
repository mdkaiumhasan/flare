import { OrbitTier, type OrbitTierCode, type SafeHavenMidpointOffer } from '@flare/proto';
import { computeCausalIrlUpliftCate } from '../hsge/hsge-omega.js';
import { deriveMetroCodeFromLatLng, haversineDistanceMeters, latLngToHexCell } from './hex-grid.js';

export const DUNBAR_INNER_ORBIT_MAX = 15;
export const DUNBAR_OUTER_ORBIT_MAX = 150;

export interface SafeHavenVenueRecord {
  readonly venueId: string;
  readonly venueName: string;
  readonly category: 'LATE_NIGHT_CAFE' | 'CAMPUS_COMMONS' | 'BOOKSTORE_LOUNGE' | 'ARTISAN_TEA_HOUSE';
  readonly metroCode: string;
  readonly spatialCellId: string;
  readonly publicLat: number;
  readonly publicLng: number;
  readonly addressLine: string;
  readonly discountPercent: number;
  readonly perkSummary: string;
  readonly openHour24: number;
  readonly closeHour24: number;
  readonly is24Hours: boolean;
  readonly staffVerifiedSafe: boolean;
}

export interface MidpointSelectionInput {
  readonly userALat: number;
  readonly userALng: number;
  readonly userBLat: number;
  readonly userBLng: number;
  readonly orbitTier: OrbitTierCode;
  readonly mutualResonates: number;
  readonly minTrustAura: number;
  readonly adverseWeatherSeverity?: number;
  readonly localHour24: number;
  readonly venues?: readonly SafeHavenVenueRecord[];
}

export interface PersonalizedMidpointPair {
  readonly venue: SafeHavenVenueRecord;
  /** Personalized offer for User A (contains ONLY User A's travel time — zero triangulation leak!). */
  readonly offerForUserA: SafeHavenMidpointOffer;
  /** Personalized offer for User B (contains ONLY User B's travel time — zero triangulation leak!). */
  readonly offerForUserB: SafeHavenMidpointOffer;
  readonly causalIrlUpliftCate: number;
  readonly travelAsymmetryMinutes: number;
}

function makeSeedVenue(params: {
  venueId: string;
  venueName: string;
  category: SafeHavenVenueRecord['category'];
  lat: number;
  lng: number;
  addressLine: string;
  discountPercent: number;
  perkSummary: string;
  openHour24: number;
  closeHour24: number;
  is24Hours?: boolean;
}): SafeHavenVenueRecord {
  const cell = latLngToHexCell(params.lat, params.lng, 8);
  return {
    venueId: params.venueId,
    venueName: params.venueName,
    category: params.category,
    metroCode: deriveMetroCodeFromLatLng(params.lat, params.lng),
    spatialCellId: cell.cellId,
    publicLat: params.lat,
    publicLng: params.lng,
    addressLine: params.addressLine,
    discountPercent: params.discountPercent,
    perkSummary: params.perkSummary,
    openHour24: params.openHour24,
    closeHour24: params.closeHour24,
    is24Hours: Boolean(params.is24Hours),
    staffVerifiedSafe: true,
  };
}

/**
 * Curated North American Safe-Haven Third-Place Partner Catalog (USA & Canada).
 * Public venue coordinates are commercial storefronts — user origins are NEVER stored or returned.
 */
export const DEFAULT_NORTH_AMERICA_SAFE_HAVENS: readonly SafeHavenVenueRecord[] = Object.freeze([
  makeSeedVenue({
    venueId: 'shv_atx_halcyon_4th',
    venueName: 'Halcyon Coffee & Lounge (4th St)',
    category: 'LATE_NIGHT_CAFE',
    lat: 30.2669,
    lng: -97.7456,
    addressLine: '218 W 4th St, Austin, TX',
    discountPercent: 20,
    perkSummary: '20% off paired espresso or s-mores campfire flight',
    openHour24: 7,
    closeHour24: 2,
  }),
  makeSeedVenue({
    venueId: 'shv_atx_medici_guadalupe',
    venueName: 'Caffe Medici (Guadalupe Campus Edge)',
    category: 'CAMPUS_COMMONS',
    lat: 30.2856,
    lng: -97.7418,
    addressLine: '2222 Guadalupe St, Austin, TX',
    discountPercent: 15,
    perkSummary: '15% off pour-over & cortado pair',
    openHour24: 7,
    closeHour24: 23,
  }),
  makeSeedVenue({
    venueId: 'shv_atx_epoch_northloop',
    venueName: 'Epoch Coffee 24h Safe-Haven (North Loop)',
    category: 'LATE_NIGHT_CAFE',
    lat: 30.3184,
    lng: -97.7243,
    addressLine: '221 W North Loop Blvd, Austin, TX',
    discountPercent: 15,
    perkSummary: '15% off house iced mochas (24/7 staffed patio)',
    openHour24: 0,
    closeHour24: 24,
    is24Hours: true,
  }),
  makeSeedVenue({
    venueId: 'shv_atx_cosmic_soco',
    venueName: 'Cosmic Coffee + Garden (South Congress)',
    category: 'ARTISAN_TEA_HOUSE',
    lat: 30.227,
    lng: -97.7634,
    addressLine: '1215 S Congress Ave, Austin, TX',
    discountPercent: 15,
    perkSummary: '15% off matcha & botanical mocktails',
    openHour24: 8,
    closeHour24: 24,
  }),
  makeSeedVenue({
    venueId: 'shv_tor_balzacs_ryerson',
    venueName: "Balzac's Coffee Roasters (Downtown Toronto)",
    category: 'LATE_NIGHT_CAFE',
    lat: 43.6577,
    lng: -79.3788,
    addressLine: '122 Bond St, Toronto, ON',
    discountPercent: 20,
    perkSummary: '20% off Canadian maple latte pair',
    openHour24: 7,
    closeHour24: 23,
  }),
  makeSeedVenue({
    venueId: 'shv_tor_future_annex',
    venueName: 'Future Bistro Safe-Haven (Bloor Annex)',
    category: 'BOOKSTORE_LOUNGE',
    lat: 43.6662,
    lng: -79.4068,
    addressLine: '483 Bloor St W, Toronto, ON',
    discountPercent: 15,
    perkSummary: '15% off late-night tea & cheesecake slice',
    openHour24: 8,
    closeHour24: 2,
  }),
  makeSeedVenue({
    venueId: 'shv_nyc_regina_soho',
    venueName: 'Caffe Reggio Historic Safe-Haven (Greenwich Village)',
    category: 'LATE_NIGHT_CAFE',
    lat: 40.7302,
    lng: -74.0004,
    addressLine: '119 MacDougal St, New York, NY',
    discountPercent: 15,
    perkSummary: '15% off cappuccino & cannoli pair',
    openHour24: 9,
    closeHour24: 3,
  }),
  makeSeedVenue({
    venueId: 'shv_van_breka_davie',
    venueName: 'Breka Bakery & Cafe 24h (Downtown Vancouver)',
    category: 'LATE_NIGHT_CAFE',
    lat: 49.2796,
    lng: -123.1286,
    addressLine: '855 Davie St, Vancouver, BC',
    discountPercent: 20,
    perkSummary: '20% off London Fog & pastry pair (24/7 staffed)',
    openHour24: 0,
    closeHour24: 24,
    is24Hours: true,
  }),
  makeSeedVenue({
    venueId: 'shv_lax_horchata_ktown',
    venueName: 'Cafe Mak Late-Night Study Lounge (LA)',
    category: 'BOOKSTORE_LOUNGE',
    lat: 34.0635,
    lng: -118.2996,
    addressLine: '612 Shatto Pl, Los Angeles, CA',
    discountPercent: 15,
    perkSummary: '15% off artisanal tea & study table priority',
    openHour24: 10,
    closeHour24: 24,
  }),
  makeSeedVenue({
    venueId: 'shv_mtl_olimico_mileend',
    venueName: 'Cafe Olimpico Safe-Haven (Mile End Montreal)',
    category: 'LATE_NIGHT_CAFE',
    lat: 45.524,
    lng: -73.5991,
    addressLine: '124 Rue Saint-Viateur O, Montreal, QC',
    discountPercent: 15,
    perkSummary: '15% off classic crema espresso pair',
    openHour24: 6,
    closeHour24: 24,
  }),
]);

export function isSafeHavenOpenAtHour(venue: SafeHavenVenueRecord, localHour24: number): boolean {
  if (!venue.staffVerifiedSafe) return false;
  if (venue.is24Hours) return true;
  const h = ((Math.trunc(localHour24) % 24) + 24) % 24;
  if (venue.openHour24 <= venue.closeHour24) {
    return h >= venue.openHour24 && h < venue.closeHour24;
  }
  // Cross-midnight operating window (e.g. 07:00 -> 02:00)
  return h >= venue.openHour24 || h < venue.closeHour24;
}

/**
 * Estimates urban multi-modal travel time in minutes from Haversine distance:
 * <= 1.4 km -> brisk walking (~80m/min), > 1.4 km -> micro-transit/rideshare (~380m/min + 3m wait).
 */
export function estimateUrbanTravelMinutes(distanceMeters: number): number {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) return 1;
  if (distanceMeters <= 1_400) {
    return Math.max(1, Math.round(distanceMeters / 80));
  }
  return Math.max(4, Math.round(3 + (distanceMeters - 1_400) / 380 + 1_400 / 80));
}

/**
 * Phase 7.3 — Isochrone Fair-Midpoint Safe-Haven Selector powered by Core 6 Doubly-Robust CATE.
 *
 * Privacy Guarantee ("Zero-Triangulation Shield"):
 *   1. User A and User B origins are ONLY evaluated transiently in RAM and NEVER persisted or echoed.
 *   2. Snaps strictly to a discrete staff-verified commercial Safe-Haven venue (never `(latA+latB)/2`).
 *   3. Returns personalized offers (`offerForUserA` has ONLY `t_A`; `offerForUserB` has ONLY `t_B`)
 *      so neither peer can invert the midpoint or travel delta to solve for the other's home address!
 */
export function selectIsochroneSafeHavenMidpoint(
  input: MidpointSelectionInput,
): PersonalizedMidpointPair | null {
  if (
    !Number.isFinite(input.userALat) ||
    !Number.isFinite(input.userALng) ||
    !Number.isFinite(input.userBLat) ||
    !Number.isFinite(input.userBLng)
  ) {
    return null;
  }

  const catalog = input.venues && input.venues.length > 0 ? input.venues : DEFAULT_NORTH_AMERICA_SAFE_HAVENS;
  const metroA = deriveMetroCodeFromLatLng(input.userALat, input.userALng);
  const openInMetro = catalog.filter(
    (v) => v.metroCode === metroA && isSafeHavenOpenAtHour(v, input.localHour24),
  );
  const candidates =
    openInMetro.length > 0
      ? openInMetro
      : catalog.filter((v) => v.metroCode === metroA && v.staffVerifiedSafe);

  if (candidates.length === 0) return null;

  const effectiveTier =
    input.orbitTier === OrbitTier.ORBIT_TIER_INNER_ORBIT ||
    input.orbitTier === OrbitTier.ORBIT_TIER_OUTER_ORBIT
      ? input.orbitTier
      : OrbitTier.ORBIT_TIER_OUTER_ORBIT;

  let best: PersonalizedMidpointPair | null = null;
  let bestObjective = -1e9;

  for (const venue of candidates) {
    const distA = haversineDistanceMeters(input.userALat, input.userALng, venue.publicLat, venue.publicLng);
    const distB = haversineDistanceMeters(input.userBLat, input.userBLng, venue.publicLat, venue.publicLng);
    const tA = estimateUrbanTravelMinutes(distA);
    const tB = estimateUrbanTravelMinutes(distB);
    const asymmetry = Math.abs(tA - tB);
    const maxLeg = Math.max(tA, tB);

    const cate = computeCausalIrlUpliftCate({
      orbitTier: effectiveTier,
      mutualResonates: Math.max(1, input.mutualResonates),
      travelMinutesA: tA,
      travelMinutesB: tB,
      venueDiscountPct: venue.discountPercent,
      userTrustAura: input.minTrustAura,
      adverseWeatherSeverity: input.adverseWeatherSeverity ?? 0,
      localHour24: input.localHour24,
    });

    // Isochrone fairness objective: maximize CATE while strongly penalizing unequal travel burden
    const overCapPenalty = maxLeg > 30 ? (maxLeg - 30) * 0.04 : 0;
    const objective = cate - asymmetry * 0.018 - overCapPenalty;

    if (objective > bestObjective) {
      bestObjective = objective;
      best = {
        venue,
        offerForUserA: {
          venueId: venue.venueId,
          venueName: venue.venueName,
          category: venue.category,
          spatialCellId: venue.spatialCellId,
          discountPercent: venue.discountPercent,
          perkSummary: venue.perkSummary,
          estimatedTravelMinutes: tA,
        },
        offerForUserB: {
          venueId: venue.venueId,
          venueName: venue.venueName,
          category: venue.category,
          spatialCellId: venue.spatialCellId,
          discountPercent: venue.discountPercent,
          perkSummary: venue.perkSummary,
          estimatedTravelMinutes: tB,
        },
        causalIrlUpliftCate: cate,
        travelAsymmetryMinutes: asymmetry,
      };
    }
  }

  return best;
}
