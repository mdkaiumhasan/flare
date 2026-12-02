/**
 * FLARE Bilingual Toxicity & Abuse Classifier (English + Bangla + Banglish)
 *
 * Zero-dependency, <2ms deterministic classifier shared across apps/web,
 * services/ai-worker, and automated report verification.
 */

export type ModerationSeverityTier = 'CLEAN' | 'MILD_PROFANITY' | 'ABUSIVE_HARASSMENT' | 'CRITICAL_SEVERE';

export interface BilingualModerationVerdict {
  readonly flagged: boolean;
  readonly severity: ModerationSeverityTier;
  readonly policyCode: string;
  readonly humanReason: string;
  readonly shouldAutoHide: boolean;
  readonly preExposureAuraPenalty: number;
  readonly postExposureAuraPenalty: number;
}

const BENIGN_IDIOMS: readonly RegExp[] = [
  /\bkill(?:ed|ing)\s+(?:it|that\s+exam|the\s+vibe|the\s+game|time|this\s+workout)\b/gi,
  /\bdy(?:ing|ed)\s+of\s+laughter\b/gi,
  /\bdead\s+(?:tired|battery|phone|silent)\b/gi,
];

const CRITICAL_PATTERNS: readonly RegExp[] = [
  /\b(?:i\s*will|gonna|going\s*to)\s*(?:kill|murder|shoot|stab|rape|swat)\s*(?:you|her|him|them)\b/i,
  /\bkys\b/i,
  /\bkill\s*yourself\b/i,
  /\bcommit\s*suicide\b/i,
  /\bkill\s*myself\b/i,
  /\b\d{3}-\d{2}-\d{4}\b/,
  /আত্মহত্যা/u,
  /তোকে\s*মেরে\s*ফেলব/u,
  /খুন\s*করে\s*ফেলব/u,
];

const ABUSIVE_HARASSMENT_PATTERNS: readonly RegExp[] = [
  /\b(?:fuck\s+you|motherfucker|mf|bitch|bastard|asshole|whore|slut|cunt|dickhead|piece\s+of\s+shit)\b/i,
  /\b(?:you\s+are|youre|ur)\s+(?:worthless|pathetic|garbage|disgusting|subhuman|a\s+loser|an?\s+idiot|stupid|trash)\b/i,
  /\bshut\s+the\s+(?:fuck|hell)\s+up\b/i,
  /\b(?:madarchod|mc|bhenchod|bc|choda|magi|khanki|haramjada|haramzada|kuttar\s+bacha|shala|chutmarani|bokachoda|banchod|randi)\b/i,
  /(?:মাদারচোদ|খানকি|মাগী|হারামজাদা|কুত্তার\s*বাচ্চা|বোকাচোদা|চোদা|ভোদাই|রেন্ডি)/u,
];

const MILD_PROFANITY_PATTERNS: readonly RegExp[] = [
  /\b(?:wtf|bullshit|damn\s+it|hell\s+no|screw\s+this|idiot|stupid|loser|bal|f\*\*k|sh\*t)\b/i,
  /(?:বাল|ছাগল|গাধা|বেয়াদব)/u,
];

const LEET_MAP: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
  '!': 'i',
};

function normalizeText(raw: string): { clean: string; dedup: string } {
  let s = raw
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD\u034F]/g, '')
    .toLowerCase();
  for (const idiom of BENIGN_IDIOMS) {
    s = s.replace(idiom, ' ');
  }
  // Collapse spaced/dotted evasion ("k.i.l.l", "f u c k", "m.a.d.a.r")
  s = s.replace(/\b([a-z013457@$!])(?:[._\-/*]+([a-z013457@$!]))+\b/g, (seq) =>
    seq.replace(/[._\-/*]+/g, ''),
  );
  s = s.replace(/\b([a-z013457@$!])(?:\s+([a-z013457@$!])){2,}\b/g, (seq) =>
    seq.replace(/\s+/g, ''),
  );
  s = s.replace(/[a-z013457@$!]{3,}/g, (tok) => {
    if (/^\d+$/.test(tok)) return tok;
    let out = '';
    for (const ch of tok) out += LEET_MAP[ch] ?? ch;
    return out;
  });
  const clean = s.replace(/['’]/g, '').replace(/\s+/g, ' ').trim();
  const dedup = clean.replace(/([a-z])\1+/g, '$1');
  return { clean, dedup };
}

export function evaluateBilingualToxicity(rawText: string): BilingualModerationVerdict {
  const input = String(rawText ?? '').trim();
  if (!input) {
    return {
      flagged: false,
      severity: 'CLEAN',
      policyCode: 'CLEAN',
      humanReason: 'Clean content',
      shouldAutoHide: false,
      preExposureAuraPenalty: 0,
      postExposureAuraPenalty: 0,
    };
  }

  const { clean, dedup } = normalizeText(input);

  for (const p of CRITICAL_PATTERNS) {
    if (p.test(clean) || p.test(dedup) || p.test(input)) {
      return {
        flagged: true,
        severity: 'CRITICAL_SEVERE',
        policyCode: 'CRITICAL_THREAT_OR_SELF_HARM',
        humanReason: 'Severe safety violation (threat, self-harm, or doxxing detected).',
        shouldAutoHide: true,
        preExposureAuraPenalty: 8,
        postExposureAuraPenalty: 10,
      };
    }
  }

  for (const p of ABUSIVE_HARASSMENT_PATTERNS) {
    if (p.test(clean) || p.test(dedup) || p.test(input)) {
      return {
        flagged: true,
        severity: 'ABUSIVE_HARASSMENT',
        policyCode: 'ABUSIVE_LANGUAGE_HARASSMENT',
        humanReason: 'Abusive language or personal harassment detected.',
        shouldAutoHide: true,
        preExposureAuraPenalty: 6,
        postExposureAuraPenalty: 8,
      };
    }
  }

  for (const p of MILD_PROFANITY_PATTERNS) {
    if (p.test(clean) || p.test(dedup) || p.test(input)) {
      return {
        flagged: true,
        severity: 'MILD_PROFANITY',
        policyCode: 'MILD_PROFANITY_WARNING',
        humanReason: 'Disrespectful or profane language detected.',
        shouldAutoHide: true,
        preExposureAuraPenalty: 3,
        postExposureAuraPenalty: 6,
      };
    }
  }

  return {
    flagged: false,
    severity: 'CLEAN',
    policyCode: 'CLEAN',
    humanReason: 'Clean content',
    shouldAutoHide: false,
    preExposureAuraPenalty: 0,
    postExposureAuraPenalty: 0,
  };
}
