import { BARS, DRUM_ROWS, KITS, LANES, LOOP_BY_ID, MIN_SAMPLE_BARS, STEPS, type KitId } from './config';
import type { Beat, DrumSteps } from './types';

/** Players can keep one drum pattern or build up to eight (A–H). */
export const MAX_DRUM_PATTERNS = 8;
export const PATTERN_LETTERS = 'ABCDEFGH';

export function emptyBeat(kit: KitId = 'boombap'): Beat {
  const groove = KITS.find((k) => k.id === kit)!.groove;
  return {
    place: { sample: {}, chords: {}, melody: {}, bass: {}, fx: {} },
    drumOn: Array(BARS).fill(true),
    kit,
    steps: Object.fromEntries(DRUM_ROWS.map((r) => [r.id, [...groove[r.id]]])) as Beat['steps'],
  };
}

/** Firestore and JSON round trips can drop empty maps; this restores the full shape. */
export function normalizeBeat(b: Partial<Beat> | undefined | null): Beat {
  const base = emptyBeat((b?.kit as KitId) || 'boombap');
  if (!b) return base;
  const place = { ...base.place };
  for (const lane of LANES) place[lane.id] = { ...(b.place?.[lane.id] || {}) };
  const count = drumStepCount(b);
  const fit = (source?: Partial<DrumSteps>): DrumSteps => Object.fromEntries(DRUM_ROWS.map(r => {
    const row = source?.[r.id];
    return [r.id, Array.from({ length: count }, (_, i) => (row && row[i] ? 1 : 0))];
  })) as DrumSteps;
  const steps = b.steps ? fit(b.steps) : base.steps;
  // Older eight-bar beats keep their existing toggles; new bars start enabled.
  const drumOn = Array.from({ length: BARS }, (_, i) => b.drumOn?.[i] ?? true);
  const beat: Beat = { place, drumOn, kit: base.kit, steps };
  const patterns = Array.isArray(b.patterns) ? b.patterns.slice(0, MAX_DRUM_PATTERNS - 1).map(fit) : [];
  if (patterns.length) {
    beat.patterns = patterns;
    beat.drumPattern = Array.from({ length: BARS }, (_, i) => {
      const value = b.drumPattern?.[i];
      return Number.isInteger(value) && value! >= 0 && value! <= patterns.length ? value! : 0;
    });
  }
  return beat;
}

export function drumPatterns(b: Beat): DrumSteps[] {
  return [b.steps, ...(b.patterns || [])];
}

/** Index of the drum pattern a bar plays (0 = A). */
export function patternAt(b: Beat, bar: number): number {
  const index = b.drumPattern?.[bar] ?? 0;
  return index < drumPatterns(b).length ? index : 0;
}

export function barSteps(b: Beat, bar: number): DrumSteps {
  return drumPatterns(b)[patternAt(b, bar)];
}

/** Adds a copy of an existing pattern so variations start from what the player already likes. */
export function addPattern(beat: Beat, copyFrom: number): { beat: Beat; index: number } {
  const next = cloneBeat(beat);
  const all = drumPatterns(next);
  if (all.length >= MAX_DRUM_PATTERNS) return { beat: next, index: copyFrom };
  next.patterns = [...(next.patterns || []), JSON.parse(JSON.stringify(all[copyFrom] || next.steps))];
  next.drumPattern = next.drumPattern || Array(BARS).fill(0);
  return { beat: next, index: all.length };
}

/** Removes a pattern; bars that used it fall back to pattern A. */
export function removePattern(beat: Beat, index: number): Beat {
  const next = cloneBeat(beat);
  const all = drumPatterns(next);
  if (all.length < 2 || index < 0 || index >= all.length) return next;
  all.splice(index, 1);
  const map = (value: number) => value === index ? 0 : value > index ? value - 1 : value;
  const bars = (next.drumPattern || Array(BARS).fill(0)).map(map);
  next.steps = all[0];
  if (all.length > 1) { next.patterns = all.slice(1); next.drumPattern = bars; }
  else { delete next.patterns; delete next.drumPattern; }
  return next;
}

export function drumStepCount(b: Partial<Beat>): 8 | 16 {
  return Object.values(b.steps || {}).some(row => row.length > 8) ? 16 : 8;
}

/** Both resolutions fill one bar; preserve hits on their musical positions. */
export function resizeDrums(beat: Beat, count: 8 | 16): Beat {
  const current = drumStepCount(beat);
  const next = cloneBeat(beat);
  if (current === count) return next;
  const resize = (source: DrumSteps): DrumSteps => Object.fromEntries(DRUM_ROWS.map(({ id }) => [id, Array.from({ length: count }, (_, i) => count === 16
    ? (i % 2 === 0 ? source[id][i / 2] || 0 : 0)
    : source[id][i * 2] || 0)])) as DrumSteps;
  next.steps = resize(beat.steps);
  if (beat.patterns) next.patterns = beat.patterns.map(resize);
  return next;
}

export function sampleBars(b: Beat): number {
  return Object.keys(b.place.sample || {}).length;
}

export function canSubmit(b: Beat): boolean {
  return sampleBars(b) >= MIN_SAMPLE_BARS;
}

export function loopIdsIn(b: Beat): string[] {
  const ids = new Set<string>();
  for (const lane of LANES) for (const id of Object.values(b.place[lane.id] || {})) if (LOOP_BY_ID[id]) ids.add(id);
  return [...ids];
}

export function cloneBeat(b: Beat): Beat {
  return JSON.parse(JSON.stringify(b));
}
