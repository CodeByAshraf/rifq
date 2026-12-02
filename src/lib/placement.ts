/**
 * «حدّد مستواك»: where a learner starts. Someone who already knows part of the Quran marks it,
 * answers a few questions on every part of it (src/lib/quiz.ts), and picks a direction; parts
 * answered well go into calm revision, weaker parts are revised sooner, and new memorizing
 * starts at the first verse they do not know. Pure functions, tested in scripts/test-validation.mjs.
 */
import INDEX from "@/data/mushaf-index.json";
import { dayOffset, localDay } from "@/lib/dates";
import { SURAHS, toArabicDigits } from "@/lib/quran";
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

/** @public (tests) */
export const surahVerses = (s: number): string[] => Array.from({ length: SURAHS[s - 1].verses }, (_, i) => `${s}:${i + 1}`);

/** Known verses enter revision, spread over two weeks (about the same number each day) so the
 *  learner is not met with hundreds of verses on the first day. Not passing the check means they
 *  are reviewed sooner and start as "learning". Existing progress is never overwritten. */
export function placeVerses(verses: Record<string, VerseProgress>, known: string[], passed: boolean, now = new Date(), offset = 0): Record<string, VerseProgress> {
  const out = { ...verses };
  const today = localDay(now);
  const spread = passed ? 14 : 7;
  let i = offset;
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

/** A part of what the learner says they know, checked on its own: a surah, a few surahs, or a juz'. */
export interface Unit {
  label: string;
  verses: string[];
  surahs: number[];
}

const chunk = <T,>(arr: T[], n: number): T[][] => {
  const size = Math.ceil(arr.length / n);
  return Array.from({ length: Math.ceil(arr.length / size) }, (_, i) => arr.slice(i * size, (i + 1) * size));
};

/** Units for chosen surahs: each surah alone, or (more than 8) up to 8 groups of neighbours. */
export function surahUnits(surahs: number[]): Unit[] {
  const sorted = [...new Set(surahs)].sort((a, b) => a - b);
  return chunk(sorted, 8).map((g) => ({
    label: g.length === 1 ? `سورة ${SURAHS[g[0] - 1].name}` : `${SURAHS[g[0] - 1].name} … ${SURAHS[g.at(-1)! - 1].name}`,
    verses: g.flatMap(surahVerses),
    surahs: g,
  }));
}

/** Juz' Amma (with Al-Fatiha) in three parts: An-Naba'..Al-Fajr, Al-Balad..Al-'Adiyat, Al-Qari'ah..An-Nas. */
export function ammaUnits(): Unit[] {
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  return [range(78, 89), range(90, 100), [1, ...range(101, 114)]].map((g) => ({
    label: g[0] === 1 ? "الفاتحة وقصار السور" : `من ${SURAHS[g[0] - 1].name} إلى ${SURAHS[g.at(-1)! - 1].name}`,
    verses: g.flatMap(surahVerses),
    surahs: g,
  }));
}

/** Units for chosen juz': each juz' alone, or (more than 10) up to 10 groups. Al-Fatiha joins the first. */
export function juzUnits(juz: number[]): Unit[] {
  const sorted = [...new Set(juz)].sort((a, b) => a - b);
  return chunk(sorted, 10).map((g, i) => {
    const verses = [...(i === 0 ? surahVerses(1) : []), ...g.flatMap(juzVerses)];
    return {
      label: g.length === 1 ? `الجزء ${toArabicDigits(g[0])}` : `الأجزاء ${toArabicDigits(g[0])}–${toArabicDigits(g.at(-1)!)}`,
      verses: [...new Set(verses)],
      surahs: [...new Set(verses.map((k) => Number(k.split(":")[0])))],
    };
  });
}

/** Questions per unit: about 9–10 in all, at least one for every unit. */
export const questionsPerUnit = (units: number) => (units <= 1 ? 6 : units === 2 ? 4 : units === 3 ? 3 : units <= 5 ? 2 : 1);

/** A unit passes with at least half its answers right (1 of 1, 1 of 2, 2 of 3). */
export const passedUnit = (right: number, total: number) => total === 0 || right >= Math.ceil(total / 2);
