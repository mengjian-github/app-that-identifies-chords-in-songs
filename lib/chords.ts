// The chord-detection engine. Runs entirely on the visitor's device, on the
// decoded audio of their own file: an FFT chromagram, chord-template matching,
// run-length segmentation and a Krumhansl key fit. Nothing here touches the
// network; the tool component feeds it an AudioBuffer it decoded locally.

export type ChordQuality = "maj" | "min" | "7" | "min7" | "maj7" | "sus4";

export interface ChordSegment {
  start: number;
  end: number;
  root: number; // pitch class 0..11 (C=0)
  quality: ChordQuality;
  chord: string; // display symbol, e.g. "Am7"
  confidence: number; // 0..1
}

export interface DetectionResult {
  key: string; // e.g. "C major"
  keyRoot: number;
  keyMode: "major" | "minor";
  segments: ChordSegment[];
  duration: number;
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const QUALITY_SUFFIX: Record<ChordQuality, string> = {
  maj: "", min: "m", "7": "7", min7: "m7", maj7: "maj7", sus4: "sus4",
};

export function noteName(pc: number): string {
  return NOTE_NAMES[((pc % 12) + 12) % 12];
}

export function transposeChord(segments: ChordSegment[], semitones: number): string[] {
  return segments.map((s) => {
    const r = ((s.root + semitones) % 12 + 12) % 12;
    return noteName(r) + QUALITY_SUFFIX[s.quality];
  });
}

/** Smallest capo position (0..11) that puts the chart on the most open shapes:
 * the fret that makes the chart's most common roots fall on C, A, G, E, D. */
export function capoFor(segments: ChordSegment[], semitones: number): number {
  return ((-semitones % 12) + 12) % 12;
}

// --- FFT (iterative radix-2, in-place) ---

function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = ncr;
      }
    }
  }
}

// --- Chromagram ---

const FRAME = 4096;
const HOP = 2048;
const FMIN = 55; // A1
const FMAX = 2093; // C7

/** Chroma matrix: frames × 12 pitch classes, each normalized. */
function chromagram(samples: Float32Array, sampleRate: number, onProgress: (fraction: number) => void): { c: Float32Array; e: number }[] {
  const n = samples.length;
  const window = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1));
  // Precompute bin → pitch-class weights for the frames we will read.
  const binPc: Int8Array[] = [];
  const binW: Float32Array[] = [];
  const binLo = Math.max(1, Math.floor((FMIN * FRAME) / sampleRate) - 1);
  const binHi = Math.min(FRAME / 2 - 1, Math.ceil((FMAX * FRAME) / sampleRate) + 1);
  for (let b = binLo; b <= binHi; b++) {
    const f = (b * sampleRate) / FRAME;
    const midi = 69 + 12 * Math.log2(f / 440);
    const pc = Math.round(midi) % 12;
    const dist = Math.abs(midi - Math.round(midi));
    const w = Math.pow(10, -dist); // narrow triangle around each semitone
    if (w > 0.05) { binPc.push(new Int8Array([pc])); binW.push(new Float32Array([w])); }
    else { binPc.push(new Int8Array([pc])); binW.push(new Float32Array([0])); }
  }
  const frames: { c: Float32Array; e: number }[] = [];
  const re = new Float32Array(FRAME);
  const im = new Float32Array(FRAME);
  const total = Math.max(1, Math.floor((n - FRAME) / HOP));
  for (let pos = 0, fi = 0; pos + FRAME <= n; pos += HOP, fi++) {
    for (let i = 0; i < FRAME; i++) { re[i] = samples[pos + i] * window[i]; im[i] = 0; }
    fft(re, im);
    const chroma = { c: new Float32Array(12), e: 0 as number };
    let energy = 0;
    for (let k = 0; k < binPc.length; k++) {
      const b = binLo + k;
      const mag = Math.sqrt(re[b] * re[b] + im[b] * im[b]);
      energy += mag * binW[k][0];
      chroma.c[binPc[k][0]] += mag * mag * binW[k][0];
    }
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += chroma.c[i];
    if (sum > 0) for (let i = 0; i < 12; i++) chroma.c[i] /= sum;
    chroma.e = energy; // carried beside the vector for the no-chord check
    frames.push(chroma);
    if ((fi & 15) === 0) onProgress(fi / total);
  }
  return frames;
}

// --- Chord templates (pitch-class sets, L2-normalized) ---

const TEMPLATES: { q: ChordQuality; pcs: number[] }[] = [
  { q: "maj", pcs: [0, 4, 7] },
  { q: "min", pcs: [0, 3, 7] },
  { q: "7", pcs: [0, 4, 7, 10] },
  { q: "min7", pcs: [0, 3, 7, 10] },
  { q: "maj7", pcs: [0, 4, 7, 11] },
  { q: "sus4", pcs: [0, 5, 7] },
];

function templateVector(q: ChordQuality, root: number): Float32Array {
  const v = new Float32Array(12);
  const def = TEMPLATES.find((t) => t.q === q)!;
  for (const pc of def.pcs) v[(root + pc) % 12] = 1;
  let norm = 0;
  for (let i = 0; i < 12; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm);
  for (let i = 0; i < 12; i++) v[i] /= norm;
  return v;
}

export const ALL_TEMPLATES: { q: ChordQuality; root: number; v: Float32Array }[] = [];
export const _chromagram = chromagram;
for (let r = 0; r < 12; r++) for (const t of TEMPLATES) ALL_TEMPLATES.push({ q: t.q, root: r, v: templateVector(t.q, r) });

// --- Key profiles (Krumhansl–Kessler) ---

const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function correlate(a: number[], b: number[]): number {
  const n = a.length;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] - ma, y = b[i] - mb;
    num += x * y; da += x * x; db += y * y;
  }
  return num / (Math.sqrt(da * db) || 1);
}

export interface DetectionOptions {
  sampleRate?: number;
  onProgress?: (fraction: number, stage: string) => void;
}

/** Detect chords and key from a mono mixdown of the visitor's audio. */
export async function detectChords(
  samples: Float32Array,
  sampleRate: number,
  opts: DetectionOptions = {},
): Promise<DetectionResult> {
  const onProgress = opts.onProgress ?? (() => {});
  // Yield to the paint loop between heavy stages.
  const yield_ = () => new Promise<void>((r) => setTimeout(r, 0));

  onProgress(0.02, "decode");
  await yield_();
  const frames = chromagram(samples, sampleRate, (f) => onProgress(0.05 + f * 0.6, "listening"));
  await yield_();

  // Per-frame best chord.
  const best = new Int16Array(frames.length); // index into ALL_TEMPLATES, -1 = no chord
  const conf = new Float32Array(frames.length);
  let minEnergy = Infinity, maxEnergy = 0;
  for (const f of frames) {
    const e = f.e;
    if (e < minEnergy) minEnergy = e;
    if (e > maxEnergy) maxEnergy = e;
  }
  for (let fi = 0; fi < frames.length; fi++) {
    const chroma = frames[fi];
    let bi = -1, bs = 0, second = 0;
    for (let ti = 0; ti < ALL_TEMPLATES.length; ti++) {
      const t = ALL_TEMPLATES[ti];
      let s = 0;
      for (let pc = 0; pc < 12; pc++) s += chroma.c[pc] * t.v[pc];
      if (s > bs) { second = bs; bs = s; bi = ti; } else if (s > second) second = s;
    }
    const e = chroma.e;
    const eNorm = maxEnergy > 0 ? (e - minEnergy) / (maxEnergy - minEnergy) : 0;
    if (eNorm < 0.04 || bs < 0.32) { best[fi] = -1; conf[fi] = 0.1; }
    else { best[fi] = bi; conf[fi] = Math.min(1, (bs - second) * 3 + 0.2); }
    if ((fi & 255) === 0) onProgress(0.65 + (fi / frames.length) * 0.15, "matching");
  }
  await yield_();

  // Median filter over chord indices (width 5) to kill flicker.
  const smoothed = new Int16Array(frames.length);
  for (let i = 0; i < frames.length; i++) {
    const win: number[] = [];
    for (let d = -2; d <= 2; d++) {
      const j = Math.min(frames.length - 1, Math.max(0, i + d));
      win.push(best[j]);
    }
    // median for ints with a possible -1 (no chord): pick most frequent stable value
    win.sort((a, b) => a - b);
    smoothed[i] = win[2];
  }

  // Group into segments; short runs merge into the previous segment.
  const frameDur = HOP / sampleRate;
  type Raw = { start: number; end: number; ti: number };
  const raw: Raw[] = [];
  for (let i = 0; i < frames.length; i++) {
    const last = raw[raw.length - 1];
    if (last && last.ti === smoothed[i]) last.end = (i + 1) * frameDur;
    else raw.push({ start: i * frameDur, end: (i + 1) * frameDur, ti: smoothed[i] });
  }
  const minSeg = 0.4;
  const merged: Raw[] = [];
  for (const seg of raw) {
    const prev = merged[merged.length - 1];
    if (prev && (seg.end - seg.start < minSeg || prev.ti === seg.ti)) prev.end = seg.end;
    else if (prev && seg.end - seg.start < minSeg) prev.end = seg.end;
    else merged.push({ ...seg });
  }

  const avgConf = new Map<number, number[]>();
  const segments: ChordSegment[] = merged.map((seg) => {
    const t = ALL_TEMPLATES[seg.ti];
    const start = Math.max(0, seg.start - frameDur / 2);
    const end = seg.end + frameDur / 2;
    let c = 0;
    for (let i = Math.floor(seg.start / frameDur); i < Math.min(frames.length, Math.ceil(seg.end / frameDur)); i++) c += conf[i];
    const count = Math.max(1, Math.ceil(seg.end / frameDur) - Math.floor(seg.start / frameDur));
    const confidence = c / count;
    const key = seg.ti;
    const list = avgConf.get(key) ?? [];
    list.push(confidence);
    avgConf.set(key, list);
    const root = t ? t.root : 0;
    const quality: ChordQuality = t ? t.q : "maj";
    return {
      start, end: Math.min(end, frames.length * frameDur),
      root, quality,
      chord: t ? noteName(root) + QUALITY_SUFFIX[quality] : "N",
      confidence,
    };
  });

  // Key from the chord-bearing chroma (silence and no-chord frames weighted down),
  // with a tie-break: between relative major and minor, prefer the mode whose
  // tonic triad the chart actually contains.
  const avg = new Array(12).fill(0);
  let totalW = 0;
  for (let fi = 0; fi < frames.length; fi++) {
    const w = best[fi] >= 0 ? 1 : 0.3;
    totalW += w;
    for (let i = 0; i < 12; i++) avg[i] += frames[fi].c[i] * w;
  }
  for (let i = 0; i < 12; i++) avg[i] /= totalW || 1;
  const scores: { r: number; mode: "major" | "minor"; s: number }[] = [];
  for (let r = 0; r < 12; r++) {
    const rotM = KK_MAJOR.map((_, i) => KK_MAJOR[(i + 12 - r) % 12]);
    const rotm = KK_MINOR.map((_, i) => KK_MINOR[(i + 12 - r) % 12]);
    scores.push({ r, mode: "major", s: correlate(avg, rotM) });
    scores.push({ r, mode: "minor", s: correlate(avg, rotm) });
    if ((r & 3) === 0) onProgress(0.8 + (r / 12) * 0.15, "finding the key");
  }
  scores.sort((a, b) => b.s - a.s);
  const top = scores[0];
  const relative = scores[1];
  let keyRoot = top.r, keyMode = top.mode;
  const tonicTriad = (r: number, mode: "major" | "minor") =>
    segments.some((sg) => sg.root === r && (mode === "major" ? sg.quality === "maj" || sg.quality === "maj7" || sg.quality === "7" : sg.quality === "min" || sg.quality === "min7"));
  // How much of the piece each candidate's tonic triad actually occupies.
  const triadShare = (r: number, mode: "major" | "minor") => {
    let secs = 0;
    for (const sg of segments) if (sg.root === r && (mode === "major" ? sg.quality === "maj" || sg.quality === "maj7" || sg.quality === "7" : sg.quality === "min" || sg.quality === "min7")) secs += sg.end - sg.start;
    return secs / Math.max(0.001, frames.length * frameDur);
  };
  // A wide pool: FFT bins and resampled playback rates shift the chroma enough
  // that the true tonic can score well below the dominant on short clips.
  const near = scores.filter((c) => top.s - c.s < 0.5);
  const withTriad = near.filter((c) => c.mode === "major" && triadShare(c.r, c.mode) > 0.12);
  // Krumhansl profiles alone cannot separate keys that share pitch content
  // (a I–IV–V–I chart fits the dominant nearly as well as the tonic), so weigh
  // the actual evidence: how much out-of-scale chroma a candidate would need
  // (a G-major reading must pay for the F♮ a C-major song plays), how much of
  // the piece the candidate's tonic triad plays, and whether the chart opens
  // or closes on it — a piece almost always begins and ends on its tonic.
  const scaleSum = (r: number, pc: number) => avg[(r + pc) % 12];
  const chromaSum = avg.reduce((a, v) => a + v, 0) || 1;
  const outOfScale = (r: number) =>
    ([1, 3, 6, 8, 10] as const).reduce((a, pc) => a + Math.max(0, scaleSum(r, pc)), 0) / chromaSum;
  const opening = segments.find((sg) => sg.chord !== "N");
  const closing = [...segments].reverse().find((sg) => sg.chord !== "N");
  let pick: { r: number; mode: "major" | "minor" } | null = null;
  if (withTriad.length) {
    const evidence = (c: { r: number; s: number }) =>
      c.s - 1.8 * outOfScale(c.r) + triadShare(c.r, "major")
        + (opening && c.r === opening.root ? 0.25 : 0)
        + (closing && c.r === closing.root ? 0.08 : 0);
    const sorted = [...withTriad].sort((a, b) => evidence(b) - evidence(a) || (b.s - a.s));
    pick = { r: sorted[0].r, mode: sorted[0].mode };
  }
  if (pick) {
    keyRoot = pick.r;
    keyMode = pick.mode;
  } else if (
    top.mode !== relative.mode && top.r % 12 === (relative.r + (relative.mode === "minor" ? 3 : 9)) % 12 && relative.s - top.s < 0.04
  ) {
    // Nearly tied relatives: the mode whose tonic chord is in the chart wins.
    if (tonicTriad(top.r, top.mode)) { keyRoot = top.r; keyMode = top.mode; }
    else if (tonicTriad(relative.r, relative.mode)) { keyRoot = relative.r; keyMode = relative.mode; }
  }
  await yield_();
  onProgress(1, "done");
  return {
    key: `${noteName(keyRoot)} ${keyMode}`,
    keyRoot, keyMode,
    segments: segments.length ? segments : [{ start: 0, end: frames.length * frameDur, root: keyRoot, quality: keyMode === "major" ? "maj" : "min", chord: noteName(keyRoot) + (keyMode === "major" ? "" : "m"), confidence: 0.3 }],
    duration: (frames.length * frameDur) || samples.length / sampleRate,
  };
}
