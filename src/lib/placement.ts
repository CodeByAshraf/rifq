/**
 * «حدّد مستواك»: where a learner starts. Someone who already knows part of the Quran marks it,
 * answers a few «أكمل الآية» questions from what they marked, and picks a direction; their known
 * verses go into revision (spread over days) and new memorizing starts at the first verse they
 * do not know. Pure functions, tested in scripts/test-validation.mjs.
 */
import INDEX from "@/data/mushaf-index.json";
import { dayOffset, localDay } from "@/lib/dates";
import { SURAHS } from "@/lib/quran";
import type { VerseProgress } from "@/lib/store";

export type Order = "reverse" | "forward";

/** Surahs in learning order. Al-Fatiha always first. reverse: An-Nas back to Al-Baqarah (children's
 *  usual path: Juz' Amma, then Tabarak...); forward: Al-Baqarah onward. */
/** @public (tests) */
export function surahOrder(order: Order): number[] {
  const rest = Array.from({ length: 113 }, (_, i) => (order === "reverse" ? 114 - i : i + 2));
  return [1, ...rest];
}

const JUZ_START = INDEX.juzStart as unknown as [number, number][];

/** All verses of a juz' (1..30) as "s:a" keys, from the King Fahd Complex juz' table. */
export function juzVerses(j: number): string[] {
  const [s0, a0] = JUZ_START[j - 1];
  const end = JUZ_START[j] ?? [115, 1];
  const out: string[] = [];
  for (let s = s0; s <= Math.min(end[0], 114); s++) {
    const last = s === end[0] ? end[1] - 1 : SURAHS[s - 1].verses;
    for (let a = s === s0 ? a0 : 1; a <= last; a++) out.push(`${s}:${a}`);
  }
  return out;
}

export const surahVerses = (s: number): string[] => Array.from({ length: SURAHS[s - 1].verses }, (_, i) => `${s}:${i + 1}`);

/** Known verses enter revision, spread over two weeks (about the same number each day) so the
 *  learner is not met with hundreds of verses on the first day. Not passing the check means they
 *  are reviewed sooner and start as "learning". Existing progress is never overwritten. */
export function placeVerses(verses: Record<string, VerseProgress>, known: string[], passed: boolean, now = new Date()): Record<string, VerseProgress> {
  const out = { ...verses };
  const today = localDay(now);
  const spread = passed ? 14 : 7;
  let i = 0;
  for (const k of known) {
    const v = out[k];
    if (v && v.state !== "not_started") continue;
    out[k] = {
      state: passed ? "good" : "learning",
      interval: passed ? 7 : 1,
      ease: 2.5,
      reps: passed ? 2 : 1,
      lapses: 0,
      due: dayOffset(i++ % spread, now),
      lastReviewed: today,
      firstLearned: today,
    };
  }
  return out;
}

/** First verse, in the learner's order, not learned yet. */
export function firstUnknown(verses: Record<string, VerseProgress>, order: Order): { surah: number; ayah: number } {
  for (const s of surahOrder(order)) {
    for (let a = 1; a <= SURAHS[s - 1].verses; a++) {
      const v = verses[`${s}:${a}`];
      if (!v || v.state === "not_started") return { surah: s, ayah: a };
    }
  }
  return { surah: 1, ayah: 1 };
}

/** A label for what someone knows, by verse count (never a claim about specific surahs). */
export function levelLabel(count: number): string {
  if (count === 0) return "بداية جديدة";
  if (count < 100) return "بداية موفّقة";
  if (count < 600) return "حافظ لسورٍ كثيرة";
  if (count < 1500) return "حافظ لأجزاء";
  if (count < 6236) return "حافظ لجزءٍ كبير من القرآن";
  return "حافظ للقرآن كاملًا";
}

export interface CheckQuestion {
  surah: number;
  ayah: number; // the verse shown; the answer is ayah + 1
  prompt: string;
  options: string[];
  answer: number; // index in options
}

/**
 * «أكمل الآية»: shows a known verse and three openings; the right one opens the next verse.
 * Every string is taken from the verified text (whole words, unchanged). `texts` maps "s:a" to
 * the verse text for the surahs involved. `r` gives randomness (tests pass a fixed one).
 */
export function makeCheck(known: string[], texts: Record<string, string>, count = 4, r: () => number = Math.random): CheckQuestion[] {
  const opening = (t: string) => {
    const w = t.split(" ");
    return w.length > 5 ? `${w.slice(0, 5).join(" ")} …` : t;
  };
  const set = new Set(known);
  const pool = known.filter((k) => {
    const [s, a] = k.split(":").map(Number);
    return set.has(`${s}:${a + 1}`) && texts[k] && texts[`${s}:${a + 1}`] && SURAHS[s - 1].verses >= 3;
  });
  const picked: CheckQuestion[] = [];
  const used = new Set<string>();
  for (let tries = 0; picked.length < count && tries < 200 && pool.length; tries++) {
    const k = pool[Math.floor(r() * pool.length)];
    if (used.has(k)) continue;
    const [s, a] = k.split(":").map(Number);
    const right = opening(texts[`${s}:${a + 1}`]);
    // Wrong options: other verses of the same surah (not this one or the next), distinct openings.
    const others = Array.from({ length: SURAHS[s - 1].verses }, (_, i) => i + 1)
      .filter((x) => x !== a && x !== a + 1 && texts[`${s}:${x}`])
      .map((x) => opening(texts[`${s}:${x}`]))
      .filter((o, i, arr) => o !== right && arr.indexOf(o) === i);
    if (others.length < 2) continue;
    const wrong: string[] = [];
    while (wrong.length < 2) {
      const o = others[Math.floor(r() * others.length)];
      if (!wrong.includes(o)) wrong.push(o);
    }
    const options = [right, ...wrong];
    // Shuffle so the right answer is not always first.
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    used.add(k);
    picked.push({ surah: s, ayah: a, prompt: texts[k], options, answer: options.indexOf(right) });
  }
  return picked;
}

/** Passing: at least three quarters right (or every answer, when there are fewer than 4). */
export const passedCheck = (right: number, total: number) => total === 0 || right >= Math.ceil(total * 0.75);
