import {
  PragmaticTone,
  type PragmaticToneCode,
  SocialRoleArchetype,
  type SocialRoleArchetypeCode,
  type AcousticProsodyVector,
  type AffectiveCircumplex,
  type HumanStateTensor,
  type StateTensorInferenceRequest,
} from '@flare/proto';

export const SEMANTIC_EMBEDDING_DIM = 768;
const CONCEPT_SUBSPACE_DIM = 128;
const HASH_SUBSPACE_OFFSET = 128;
const HASH_SUBSPACE_DIM = SEMANTIC_EMBEDDING_DIM - HASH_SUBSPACE_OFFSET;
const MAX_CACHED_TENSORS = 10_000;

export interface ExtendedStateTensorRequest extends StateTensorInferenceRequest {
  readonly acousticOverride?: Partial<AcousticProsodyVector>;
  readonly pcm16Samples?: readonly number[];
  readonly activeTrackIsrc?: string;
  readonly activeTrackOffsetSec?: number;
}

interface ConceptCluster {
  readonly slotOffset: number;
  readonly keywords: readonly string[];
}

const SEMANTIC_CONCEPT_CLUSTERS: readonly ConceptCluster[] = [
  {
    slotOffset: 0,
    keywords: [
      'coffee', 'espresso', 'matcha', 'cafe', 'tea', 'ramen', 'tacos', 'pizza',
      'hungry', 'late bite', 'diner', 'bakery', 'boba', 'croissant', 'snack', 'food',
      'কফি', 'চা', 'ক্যাফে', 'আড্ডা', 'খাবার',
    ],
  },
  {
    slotOffset: 16,
    keywords: [
      'study', 'exam', 'midterm', 'finals', 'library', 'thesis', 'lab', 'lecture',
      'campus', 'dorm', 'assignment', 'deadline', 'research', 'paper', 'grad', 'class',
      'ক্যাম্পাস', 'লাইব্রেরি', 'পরীক্ষা', 'থিসিস', 'পড়াশোনা',
    ],
  },
  {
    slotOffset: 32,
    keywords: [
      'music', 'vinyl', 'guitar', 'synth', 'concert', 'gig', 'playlist', 'track',
      'album', 'jazz', 'techno', 'indie', 'band', 'piano', 'headphones', 'beat',
      'গান', 'মিউজিক', 'গিটার', 'কনসার্ট',
    ],
  },
  {
    slotOffset: 48,
    keywords: [
      'walk', 'rooftop', 'sunset', 'skyline', 'rain', 'park', 'trail', 'river',
      'bike', 'explore', 'city', 'street', 'neon', 'bridge', 'night air', 'stroll',
      'বৃষ্টি', 'হাঁটা', 'ছাদ', 'নদী', 'রাতের শহর',
    ],
  },
  {
    slotOffset: 64,
    keywords: [
      'code', 'rust', 'golang', 'startup', 'build', 'design', 'ship', 'founder',
      'ai', 'hardware', 'debug', 'hack', 'product', 'robotics', 'kernel', 'deploy',
      'কোডিং', 'স্টার্টআপ', 'ডিবাগ', 'প্রোডাক্ট',
    ],
  },
  {
    slotOffset: 80,
    keywords: [
      'life', 'meaning', 'future', 'honest', 'wonder', 'miss', 'memory', 'change',
      'growing', 'quiet', 'real talk', 'deep', 'perspective', 'grateful', 'soul', 'dream',
    ],
  },
  {
    slotOffset: 96,
    keywords: [
      'game', 'basketball', 'run', 'climb', 'bouldering', 'gym', 'soccer', 'tennis',
      'match', 'score', 'playoffs', 'arena', 'skate', 'surf', 'workout', 'sprint',
    ],
  },
  {
    slotOffset: 112,
    keywords: [
      'film', 'cinema', 'movie', 'book', 'novel', 'gallery', 'sketch', 'photo',
      'camera', 'poetry', 'museum', 'theater', 'anime', 'scifi', 'story', 'art',
    ],
  },
];

const POSITIVE_WORDS = new Set([
  'love', 'great', 'amazing', 'awesome', 'excited', 'happy', 'warm', 'grateful',
  'wonderful', 'fantastic', 'thrilled', 'beautiful', 'good', 'peaceful', 'stoked',
  'glad', 'joy', 'brilliant', 'magic', 'inspired', 'fun', 'sweet', 'cozy', 'hyped',
]);

const NEGATIVE_SITUATIONAL_WORDS = new Set([
  'stuck', 'missed', 'rain', 'soaked', 'drenched', 'delayed', 'cancelled', 'canceled',
  'broken', 'crashed', 'failed', 'dead', 'spill', 'spilled', 'traffic', 'freezing',
  'locked', 'exhausted', 'tired', 'drained', 'burnout', 'lonely', 'alone', 'stressed',
  'anxious', 'overwhelmed', 'insomnia', 'headache', 'lost', 'worst', 'rough', 'mess',
]);

const HYPERBOLIC_IRONY_OPENERS = [
  'oh great',
  'just great',
  'oh fantastic',
  'just fantastic',
  'oh wonderful',
  'just wonderful',
  'totally love',
  'absolutely love',
  'best day ever',
  'what a joy',
  'yeah right',
  'sure thing',
  'so thrilled',
  'living the dream',
  'cant wait to fail',
  'love being stuck',
  'love getting soaked',
];

const VULNERABLE_MARKERS = [
  'overwhelmed',
  'lonely',
  'exhausted',
  'homesick',
  'burned out',
  'burnt out',
  'anxious',
  'rough week',
  'rough night',
  'heavy heart',
  'need someone',
  'hard lately',
  'honestly scared',
  'miss home',
  'cant sleep',
  'feeling lost',
  'মন খারাপ',
  'একলা',
  'ক্লান্ত',
];

const EMPATHY_LISTENER_MARKERS = [
  'hear you',
  'listening',
  'tell me more',
  'here for',
  'safe space',
  'no judgment',
  'take your time',
  'how are you holding',
  'happy to listen',
  'rough day?',
];

function fnv1a32(input: string, seed = 0x811c9dc5): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

const NEGATION_TOKENS = new Set([
  'not', 'no', 'never', 'none', 'nothing', 'neither', 'hardly', 'barely',
  "don't", 'dont', "can't", 'cant', "isn't", 'isnt', "wasn't", 'wasnt',
  "won't", 'wont', "aren't", 'arent', 'নয়', 'না',
]);

function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/**
 * Computes cosine similarity in [-1, 1] between two unit-normalized 768-dim embeddings.
 */
export function cosineSimilarity768(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i += 1) {
    dot += (a[i] ?? 0) * (b[i] ?? 0);
  }
  return clamp(dot, -1, 1);
}

/**
 * Extracts deterministic AcousticProsodyVector from raw 16kHz/24kHz PCM16 samples.
 */
export function extractProsodyFromPcm16(
  samples: readonly number[],
  sampleRateHz = 16_000,
): AcousticProsodyVector {
  if (samples.length < 64) {
    return {
      pitchVariance: 22.0,
      speechRateWps: 2.6,
      vocalWarmth: 0.58,
      energyDb: -20.0,
    };
  }

  let sumSq = 0;
  let zeroCrossings = 0;
  let lowBandEnergy = 0;
  let prev = samples[0] ?? 0;

  const windowSize = Math.max(32, Math.floor(samples.length / 8));
  const localZcRates: number[] = [];
  let winCrossings = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const s = clamp((samples[i] ?? 0) / 32768, -1, 1);
    sumSq += s * s;
    if ((s >= 0 && prev < 0) || (s < 0 && prev >= 0)) {
      zeroCrossings += 1;
      winCrossings += 1;
    }
    const smoothed = 0.5 * (s + prev);
    lowBandEnergy += smoothed * smoothed;
    prev = s;

    if ((i + 1) % windowSize === 0) {
      const estHz = (winCrossings * sampleRateHz) / (2 * windowSize);
      localZcRates.push(estHz);
      winCrossings = 0;
    }
  }

  const rms = Math.sqrt(sumSq / samples.length);
  const energyDb = clamp(20 * Math.log10(Math.max(rms, 1e-4)), -60, 0);

  let pitchMean = 0;
  for (const hz of localZcRates) pitchMean += hz;
  pitchMean /= Math.max(1, localZcRates.length);

  let pitchSq = 0;
  for (const hz of localZcRates) {
    const d = hz - pitchMean;
    pitchSq += d * d;
  }
  const pitchVariance = clamp(Math.sqrt(pitchSq / Math.max(1, localZcRates.length)), 2, 120);
  const vocalWarmth = clamp(lowBandEnergy / Math.max(sumSq, 1e-6), 0.1, 0.98);
  const overallZcRatio = zeroCrossings / samples.length;
  const speechRateWps = clamp(1.4 + overallZcRatio * 14 + (rms > 0.08 ? 0.9 : 0), 0.8, 5.5);

  return {
    pitchVariance: Number(pitchVariance.toFixed(2)),
    speechRateWps: Number(speechRateWps.toFixed(2)),
    vocalWarmth: Number(vocalWarmth.toFixed(3)),
    energyDb: Number(energyDb.toFixed(2)),
  };
}

/**
 * Core 2 of `HSGE-OMEGA`: `<12ms` 4-Modal Human State Tensor Engine.
 * Fuses 768-dim semantic embeddings, Sarcasm-vs-Sincerity pragmatic disentanglement,
 * Russell's Circumplex + Vulnerability Depth, Acoustic Micro-Prosody, and Environmental Scene Vibe.
 */
export class HumanStateTensorEngine {
  private readonly latestUserTensors = new Map<string, HumanStateTensor>();

  infer(req: ExtendedStateTensorRequest, nowUnixMs = Date.now()): HumanStateTensor {
    const rawText = (req.rawText ?? '').slice(0, 2_000);
    const lowerText = rawText.toLowerCase();
    const words = tokenizeWords(rawText);

    const prosody = this.resolveProsody(req, rawText);
    const semanticEmbedding = this.compute768Embedding(lowerText, words, req);

    const { pragmaticTone, affective } = this.evaluatePragmaticAndAffect(
      rawText,
      lowerText,
      words,
      prosody,
      req,
    );

    const roleArchetype = this.classifySocialRoleArchetype(
      rawText,
      lowerText,
      words,
      pragmaticTone,
      affective,
      prosody,
    );

    const tensor: HumanStateTensor = {
      userId: req.userId,
      semanticEmbedding,
      affective,
      prosody,
      pragmaticTone,
      roleArchetype,
      activeTrackIsrc: (req.activeTrackIsrc ?? '').trim(),
      activeTrackOffsetSec: clamp(req.activeTrackOffsetSec ?? 0, 0, 86_400),
      computedAtUnixMs: nowUnixMs,
    };

    this.cacheUserTensor(req.userId, tensor);
    return tensor;
  }

  getCachedUserTensor(userId: string): HumanStateTensor | undefined {
    return this.latestUserTensors.get(userId);
  }

  shredUserState(userId: string): boolean {
    return this.latestUserTensors.delete(userId);
  }

  private cacheUserTensor(userId: string, tensor: HumanStateTensor): void {
    if (!userId) return;
    if (!this.latestUserTensors.has(userId) && this.latestUserTensors.size >= MAX_CACHED_TENSORS) {
      const oldestKey = this.latestUserTensors.keys().next().value;
      if (oldestKey !== undefined) {
        this.latestUserTensors.delete(oldestKey);
      }
    }
    this.latestUserTensors.set(userId, tensor);
  }

  private resolveProsody(req: ExtendedStateTensorRequest, rawText: string): AcousticProsodyVector {
    if (req.pcm16Samples && req.pcm16Samples.length >= 64) {
      const extracted = extractProsodyFromPcm16(req.pcm16Samples);
      const ov = req.acousticOverride;
      if (!ov) return extracted;
      return {
        pitchVariance: Number(clamp(ov.pitchVariance ?? extracted.pitchVariance, 1, 120).toFixed(2)),
        speechRateWps: Number(clamp(ov.speechRateWps ?? extracted.speechRateWps, 0.5, 6.0).toFixed(2)),
        vocalWarmth: Number(clamp(ov.vocalWarmth ?? extracted.vocalWarmth, 0.05, 1.0).toFixed(3)),
        energyDb: Number(clamp(ov.energyDb ?? extracted.energyDb, -60, 0).toFixed(2)),
      };
    }
    const exclamations = (rawText.match(/!/g) ?? []).length;
    const baseArousal = clamp(req.keystrokeArousalHint ?? 0, -1, 1);
    const basePitch = 24 + baseArousal * 12 + Math.min(18, exclamations * 5);
    const baseWps = 2.5 + baseArousal * 0.7;
    const baseWarmth = 0.62 - Math.max(0, baseArousal) * 0.08;
    const baseEnergy = -19 + baseArousal * 5;

    return {
      pitchVariance: Number(clamp(req.acousticOverride?.pitchVariance ?? basePitch, 1, 120).toFixed(2)),
      speechRateWps: Number(clamp(req.acousticOverride?.speechRateWps ?? baseWps, 0.5, 6.0).toFixed(2)),
      vocalWarmth: Number(clamp(req.acousticOverride?.vocalWarmth ?? baseWarmth, 0.05, 1.0).toFixed(3)),
      energyDb: Number(clamp(req.acousticOverride?.energyDb ?? baseEnergy, -60, 0).toFixed(2)),
    };
  }

  private compute768Embedding(
    lowerText: string,
    words: readonly string[],
    req: ExtendedStateTensorRequest,
  ): readonly number[] {
    const vec = new Float64Array(SEMANTIC_EMBEDDING_DIM);

    // 1. Structured 128-dim Semantic Concept Subspace for high semantic recall across synonyms
    const wordSet = new Set(words);
    for (const cluster of SEMANTIC_CONCEPT_CLUSTERS) {
      let hits = 0;
      for (const kw of cluster.keywords) {
        // Short ASCII keywords ('ai', 'art', 'tea', 'gym') must match whole tokens so
        // "rain"/"wait" never fire 'ai' and "heart"/"start" never fire 'art'.
        const isShortAscii = kw.length <= 3 && /^[a-z0-9]+$/.test(kw);
        if (isShortAscii ? wordSet.has(kw) : lowerText.includes(kw)) {
          hits += 1;
        }
      }
      if (hits > 0) {
        const weight = Math.min(2.4, 0.85 + Math.log1p(hits));
        for (let d = 0; d < 16; d += 1) {
          const sign = ((fnv1a32(`${cluster.slotOffset}:${d}`) & 1) === 0 ? 1 : -1);
          const idx = cluster.slotOffset + d;
          if (idx < CONCEPT_SUBSPACE_DIM) {
            vec[idx] = (vec[idx] ?? 0) + sign * weight;
          }
        }
      }
    }

    // 2. Signed Weinberger Feature Hashing across unigrams, bigrams, and character 3-grams [128..767]
    for (let i = 0; i < words.length; i += 1) {
      const w = words[i]!;
      this.projectFeature(vec, `u:${w}`, 1.0);
      if (i + 1 < words.length) {
        this.projectFeature(vec, `b:${w}_${words[i + 1]!}`, 0.75);
      }
      if (w.length >= 3) {
        for (let c = 0; c <= w.length - 3; c += 1) {
          this.projectFeature(vec, `g:${w.slice(c, c + 3)}`, 0.35);
        }
      }
    }

    // 3. Modality 4 Environmental & Circadian Context Anchors
    const weather = (req.localWeatherCode ?? 'clear').toLowerCase().trim();
    const hourBucket =
      req.localHour24 >= 22 || req.localHour24 <= 4
        ? 'late_night'
        : req.localHour24 < 12
          ? 'morning'
          : req.localHour24 < 18
            ? 'afternoon'
            : 'evening';
    this.projectFeature(vec, `env:weather:${weather}`, 0.45);
    this.projectFeature(vec, `env:circadian:${hourBucket}`, 0.45);

    if (req.activeTrackIsrc) {
      this.projectFeature(vec, `music:${req.activeTrackIsrc.toUpperCase()}`, 0.9);
    }

    // Unit L2 normalization
    let normSq = 0;
    for (let i = 0; i < SEMANTIC_EMBEDDING_DIM; i += 1) {
      const v = vec[i]!;
      normSq += v * v;
    }

    const out = new Array<number>(SEMANTIC_EMBEDDING_DIM);
    if (normSq < 1e-12) {
      out.fill(0);
      out[0] = 1;
      return out;
    }

    const invNorm = 1 / Math.sqrt(normSq);
    for (let i = 0; i < SEMANTIC_EMBEDDING_DIM; i += 1) {
      out[i] = Number((vec[i]! * invNorm).toFixed(6));
    }
    return out;
  }

  private projectFeature(vec: Float64Array, token: string, weight: number): void {
    const h1 = fnv1a32(token, 0x811c9dc5);
    const h2 = fnv1a32(token, 0x9e3779b9);
    const idx = HASH_SUBSPACE_OFFSET + (h1 % HASH_SUBSPACE_DIM);
    const sign = (h2 & 1) === 0 ? 1 : -1;
    vec[idx] = (vec[idx] ?? 0) + sign * weight;
  }

  private evaluatePragmaticAndAffect(
    rawText: string,
    lowerText: string,
    words: readonly string[],
    prosody: AcousticProsodyVector,
    req: ExtendedStateTensorRequest,
  ): { pragmaticTone: PragmaticToneCode; affective: AffectiveCircumplex } {
    let posHits = 0;
    let negHits = 0;
    for (let i = 0; i < words.length; i += 1) {
      const w = words[i]!;
      const prev1 = i >= 1 ? words[i - 1] : undefined;
      const prev2 = i >= 2 ? words[i - 2] : undefined;
      const isNegated =
        (prev1 !== undefined && NEGATION_TOKENS.has(prev1)) ||
        (prev2 !== undefined && NEGATION_TOKENS.has(prev2));

      if (POSITIVE_WORDS.has(w)) {
        if (isNegated) {
          negHits += 1;
        } else {
          posHits += 1;
        }
      } else if (NEGATIVE_SITUATIONAL_WORDS.has(w)) {
        if (!isNegated) {
          negHits += 1;
        }
      }
    }

    const hasHyperbolicOpener = HYPERBOLIC_IRONY_OPENERS.some((phrase) => lowerText.includes(phrase));
    const hasExplicitIronyTag =
      lowerText.includes('/s') ||
      lowerText.includes('yeah right') ||
      lowerText.includes('lol sure') ||
      /"(great|amazing|fun|wonderful|love|fantastic)"/i.test(rawText);

    // Acoustic-lexical incongruence: positive words spoken in a flat, deadpan monotone.
    // Requires audible energy so silent / all-zero PCM16 buffers (-60 dB) never fake sarcasm.
    const hasDeadpanProsodyContrast =
      posHits >= 1 &&
      prosody.energyDb > -45 &&
      prosody.pitchVariance < 13.5 &&
      prosody.vocalWarmth < 0.36;

    const isSarcasticOrIronic =
      hasExplicitIronyTag ||
      (hasHyperbolicOpener && (negHits >= 1 || lowerText.includes('...'))) ||
      (posHits >= 1 && negHits >= 2 && lowerText.includes('!')) ||
      hasDeadpanProsodyContrast;

    let vulnerableHits = 0;
    for (const marker of VULNERABLE_MARKERS) {
      if (lowerText.includes(marker)) vulnerableHits += 1;
    }

    const firstPersonCount = words.filter((w) => w === 'i' || w === "i'm" || w === 'im' || w === 'my' || w === 'me').length;
    const exclamations = (rawText.match(/!/g) ?? []).length;
    const isLateNight = req.localHour24 >= 23 || req.localHour24 <= 4;
    const weatherMoodShift =
      /rain|storm|fog|snow/i.test(req.localWeatherCode ?? '') ? 0.08 : 0;

    let pragmaticTone: PragmaticToneCode = PragmaticTone.PRAGMATIC_TONE_SINCERE;
    let valence = clamp((posHits - negHits * 0.95) * 0.28, -0.95, 0.95);

    if (isSarcasticOrIronic) {
      pragmaticTone = PragmaticTone.PRAGMATIC_TONE_PLAYFUL_IRONY;
      // Invert naive positive lexical valence so sarcastic complaints are never misread as joyful sincerity
      valence = clamp(-0.22 - negHits * 0.14 + (hasExplicitIronyTag ? -0.08 : 0), -0.75, 0.12);
    } else if (vulnerableHits > 0 || (negHits >= 2 && firstPersonCount >= 2)) {
      pragmaticTone = PragmaticTone.PRAGMATIC_TONE_VULNERABLE_VENT;
      valence = clamp(valence - 0.22, -0.92, 0.05);
    } else if (
      (exclamations >= 2 || (req.keystrokeArousalHint ?? 0) > 0.55 || prosody.speechRateWps > 3.6) &&
      posHits >= 1
    ) {
      pragmaticTone = PragmaticTone.PRAGMATIC_TONE_HIGH_ENERGY_HYPE;
      valence = clamp(Math.max(0.35, valence + 0.25), -1, 0.98);
    }

    const keystrokeHint = clamp(req.keystrokeArousalHint ?? 0, -1, 1);
    const prosodyArousal = clamp(
      (prosody.speechRateWps - 2.5) * 0.28 + (prosody.energyDb + 20) * 0.02,
      -0.6,
      0.7,
    );
    const circadianCalm = isLateNight ? -0.1 : 0.04;
    const arousal = clamp(
      keystrokeHint * 0.45 + prosodyArousal * 0.4 + Math.min(0.35, exclamations * 0.12) + circadianCalm,
      -1,
      1,
    );

    const vulnerabilityDepth = clamp(
      0.18 +
        vulnerableHits * 0.3 +
        Math.min(0.24, firstPersonCount * 0.06) +
        (isLateNight ? 0.12 : 0) +
        weatherMoodShift -
        (pragmaticTone === PragmaticTone.PRAGMATIC_TONE_HIGH_ENERGY_HYPE ? 0.1 : 0),
      0.05,
      0.99,
    );

    return {
      pragmaticTone,
      affective: {
        valence: Number(valence.toFixed(3)),
        arousal: Number(arousal.toFixed(3)),
        vulnerabilityDepth: Number(vulnerabilityDepth.toFixed(3)),
      },
    };
  }

  private classifySocialRoleArchetype(
    rawText: string,
    lowerText: string,
    words: readonly string[],
    pragmaticTone: PragmaticToneCode,
    affective: AffectiveCircumplex,
    prosody: AcousticProsodyVector,
  ): SocialRoleArchetypeCode {
    const hasQuestion = rawText.includes('?') || /\b(anyone|who wants|down for|what if|curious)\b/.test(lowerText);
    const listenerMatch = EMPATHY_LISTENER_MARKERS.some((m) => lowerText.includes(m));

    if (listenerMatch || (prosody.vocalWarmth >= 0.72 && affective.arousal <= 0.15 && !hasQuestion)) {
      return SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER;
    }
    if (
      hasQuestion ||
      pragmaticTone === PragmaticTone.PRAGMATIC_TONE_HIGH_ENERGY_HYPE ||
      pragmaticTone === PragmaticTone.PRAGMATIC_TONE_PLAYFUL_IRONY
    ) {
      return SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST;
    }
    if (words.length >= 22) {
      return SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_STORYTELLER;
    }
    return SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_BALANCED_PEER;
  }
}
