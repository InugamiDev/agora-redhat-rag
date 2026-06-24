// intent: text-to-viseme conversion engine with audio-gated playback
// status: done
// next: consumed by Avatar3D and Avatar2D for text-driven lip sync
// confidence: high

// ─── Types ───

export interface VisemeEntry {
  viseme: string;
  duration: number; // ms
}

export interface VisemeTickResult {
  viseme: string;
  intensity: number;
  nextViseme: string;
  blend: number; // 0..1 blend toward nextViseme
}

// ─── Grapheme-to-viseme mapping ───
// Ordered longest-match-first for multi-character patterns

interface GraphemeRule {
  pattern: string;
  viseme: string;
}

const GRAPHEME_RULES: GraphemeRule[] = [
  // Multi-character patterns first (longest match)
  { pattern: "th", viseme: "viseme_TH" },
  { pattern: "sh", viseme: "viseme_CH" },
  { pattern: "ch", viseme: "viseme_CH" },
  { pattern: "ng", viseme: "viseme_kk" },
  { pattern: "oo", viseme: "viseme_U" },
  { pattern: "ee", viseme: "viseme_I" },
  { pattern: "ea", viseme: "viseme_I" },
  { pattern: "ou", viseme: "viseme_U" },
  { pattern: "ow", viseme: "viseme_O" },
  { pattern: "aw", viseme: "viseme_aa" },
  { pattern: "ah", viseme: "viseme_aa" },
  { pattern: "oh", viseme: "viseme_O" },
  { pattern: "uh", viseme: "viseme_U" },
  { pattern: "eh", viseme: "viseme_E" },
  { pattern: "ai", viseme: "viseme_E" },
  { pattern: "ay", viseme: "viseme_E" },
  { pattern: "ei", viseme: "viseme_E" },
  { pattern: "ey", viseme: "viseme_I" },
  { pattern: "ie", viseme: "viseme_I" },
  { pattern: "oi", viseme: "viseme_O" },
  { pattern: "oy", viseme: "viseme_O" },
  { pattern: "ph", viseme: "viseme_FF" },
  { pattern: "wh", viseme: "viseme_U" },
  { pattern: "ck", viseme: "viseme_kk" },
  { pattern: "qu", viseme: "viseme_kk" },
];

const SINGLE_CHAR_MAP: Record<string, string> = {
  a: "viseme_aa",
  e: "viseme_E",
  i: "viseme_I",
  o: "viseme_O",
  u: "viseme_U",
  y: "viseme_I",
  p: "viseme_PP",
  b: "viseme_PP",
  m: "viseme_PP",
  f: "viseme_FF",
  v: "viseme_FF",
  t: "viseme_DD",
  d: "viseme_DD",
  n: "viseme_DD",
  l: "viseme_DD",
  k: "viseme_kk",
  g: "viseme_kk",
  c: "viseme_kk",
  s: "viseme_SS",
  z: "viseme_SS",
  j: "viseme_CH",
  r: "viseme_RR",
  h: "viseme_aa",
  w: "viseme_U",
  x: "viseme_kk",
  q: "viseme_kk",
};

// ─── Duration constants (ms) ───

const VOWEL_DURATION = 100;
const CONSONANT_DURATION = 60;
const PAUSE_DURATION = 120;
const WORD_GAP_DURATION = 80;

const VOWEL_VISEMES = new Set([
  "viseme_aa",
  "viseme_E",
  "viseme_I",
  "viseme_O",
  "viseme_U",
]);

function visemeDuration(viseme: string): number {
  if (viseme === "viseme_sil") return PAUSE_DURATION;
  if (VOWEL_VISEMES.has(viseme)) return VOWEL_DURATION;
  return CONSONANT_DURATION;
}

// ─── Text-to-viseme conversion ───

export function textToVisemeSequence(text: string): VisemeEntry[] {
  const sequence: VisemeEntry[] = [];
  const lower = text.toLowerCase();
  let i = 0;

  while (i < lower.length) {
    const ch = lower[i];

    // Whitespace -> word gap silence
    if (/\s/.test(ch)) {
      // Collapse consecutive whitespace
      if (
        sequence.length === 0 ||
        sequence[sequence.length - 1].viseme !== "viseme_sil"
      ) {
        sequence.push({ viseme: "viseme_sil", duration: WORD_GAP_DURATION });
      }
      i++;
      continue;
    }

    // Punctuation -> pause
    if (/[.,;:!?'"()\-—]/.test(ch)) {
      if (
        sequence.length === 0 ||
        sequence[sequence.length - 1].viseme !== "viseme_sil"
      ) {
        sequence.push({ viseme: "viseme_sil", duration: PAUSE_DURATION });
      }
      i++;
      continue;
    }

    // Non-alpha -> skip
    if (!/[a-z]/.test(ch)) {
      i++;
      continue;
    }

    // Try multi-character rules (longest match first)
    let matched = false;
    for (const rule of GRAPHEME_RULES) {
      const len = rule.pattern.length;
      if (i + len <= lower.length && lower.substring(i, i + len) === rule.pattern) {
        sequence.push({ viseme: rule.viseme, duration: visemeDuration(rule.viseme) });
        i += len;
        matched = true;
        break;
      }
    }

    if (!matched) {
      // Single character mapping
      const viseme = SINGLE_CHAR_MAP[ch] || "viseme_DD";
      sequence.push({ viseme, duration: visemeDuration(viseme) });
      i++;
    }
  }

  return sequence;
}

// ─── VisemePlayer: audio-gated playback with smooth blending ───

const AUDIO_GATE_THRESHOLD = 0.015;
const BLEND_OVERLAP_RATIO = 0.35; // start blending to next viseme at 35% remaining

export class VisemePlayer {
  private sequence: VisemeEntry[] = [];
  private index = 0;
  private elapsed = 0; // ms elapsed in current viseme
  private playing = false;

  play(sequence: VisemeEntry[]): void {
    this.sequence = sequence;
    this.index = 0;
    this.elapsed = 0;
    this.playing = sequence.length > 0;
  }

  reset(): void {
    this.sequence = [];
    this.index = 0;
    this.elapsed = 0;
    this.playing = false;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  /**
   * Advance the player by dt seconds, gated by audioLevel.
   * Returns current viseme, intensity, next viseme, and blend factor.
   */
  tick(dt: number, audioLevel: number): VisemeTickResult {
    const silent: VisemeTickResult = {
      viseme: "viseme_sil",
      intensity: 0,
      nextViseme: "viseme_sil",
      blend: 0,
    };

    if (!this.playing || this.sequence.length === 0) {
      return silent;
    }

    // Audio gating: only advance when audio is actually playing
    if (audioLevel > AUDIO_GATE_THRESHOLD) {
      this.elapsed += dt * 1000; // convert to ms
    }

    // Advance through sequence
    while (
      this.index < this.sequence.length &&
      this.elapsed >= this.sequence[this.index].duration
    ) {
      this.elapsed -= this.sequence[this.index].duration;
      this.index++;
    }

    // Finished sequence
    if (this.index >= this.sequence.length) {
      this.playing = false;
      return silent;
    }

    const current = this.sequence[this.index];
    const next =
      this.index + 1 < this.sequence.length
        ? this.sequence[this.index + 1]
        : { viseme: "viseme_sil", duration: 0 };

    // Compute blend: smooth transition toward next viseme near the end
    const progress = current.duration > 0 ? this.elapsed / current.duration : 0;
    const blendStart = 1 - BLEND_OVERLAP_RATIO;
    const blend =
      progress > blendStart
        ? (progress - blendStart) / BLEND_OVERLAP_RATIO
        : 0;

    // Intensity scales with audio level, clamped
    const intensity = Math.min(audioLevel * 3, 1);

    return {
      viseme: current.viseme,
      intensity,
      nextViseme: next.viseme,
      blend: Math.min(blend, 1),
    };
  }
}
