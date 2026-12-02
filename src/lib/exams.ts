/**
 * «اختبارات الحفظ»: friendly, comprehensive checks unlocked by what the learner has memorized.
 *  - A stage exam every 40 verses learned: most questions on the latest 40, some on older ones.
 *  - A juz' exam when a whole juz' is learned.
 * No timer and no failing grade: every try earns at least one star, a score of 70% or more
 * «passes» (and earns a certificate), and verses answered wrong go back into revision.
 * Pure functions, tested in scripts/test-validation.mjs.
 */
import { juzVerses } from "@/lib/placement";
import { toArabicDigits } from "@/lib/quran";
import type { QuizKind } from "@/lib/quiz";
import type { VerseProgress } from "@/lib/store";

export const STAGE = 40;
export const PASS = 70;

export interface Exam {
  id: string; // "stage-3", "juz-30"
  title: string;
  /** Everything the exam may ask about. */
  scope: string[];
  /** Verses most questions are about. */
  focus: string[];
  count: number;
  kinds: QuizKind[];
}

export interface ExamResult {
  best: number; // percent
  stars: number; // 1..3
  at: string; // ISO time of the last try
  tries: number;
}

export function examTitle(id: string): string {
  const [kind, n] = id.split("-");
  if (kind === "juz") return Number(n) === 30 ? "اختبار جزء عمّ" : `اختبار الجزء ${toArabicDigits(n)}`;
  return `اختبار المرحلة ${toArabicDigits(n)}`;
}

export const examStars = (pct: number) => (pct >= 90 ? 3 : pct >= PASS ? 2 : 1);

const learnedKeys = (verses: Record<string, VerseProgress>) =>
  Object.entries(verses)
    .filter(([, v]) => v.state !== "not_started")
    .sort(([ka, a], [kb, b]) => (a.firstLearned || "").localeCompare(b.firstLearned || "") || order(ka) - order(kb))
    .map(([k]) => k);
const order = (k: string) => {
  const [s, a] = k.split(":").map(Number);
  return s * 1000 + a;
};

/**
 * Exams open to the learner: the latest stage reached (earlier stages are covered by it), then
 * every juz' learned in full, newest juz' number first.
 */
export function openExams(verses: Record<string, VerseProgress>): Exam[] {
  const keys = learnedKeys(verses);
  const out: Exam[] = [];
  const n = Math.floor(keys.length / STAGE);
  if (n >= 1) {
    const scope = keys.slice(0, n * STAGE);
    out.push({ id: `stage-${n}`, title: examTitle(`stage-${n}`), scope, focus: scope.slice(-STAGE), count: 10, kinds: ["next", "missing", "order", "prev", "surah"] });
  }
  const set = new Set(keys);
  for (let j = 30; j >= 1; j--) {
    const v = juzVerses(j);
    if (v.every((k) => set.has(k))) out.push({ id: `juz-${j}`, title: examTitle(`juz-${j}`), scope: v, focus: v, count: 12, kinds: ["next", "missing", "surah", "order", "prev"] });
  }
  return out;
}

/** The exam to suggest now: the first open one not passed yet. */
export const suggestedExam = (verses: Record<string, VerseProgress>, results: Record<string, ExamResult> = {}) =>
  openExams(verses).find((e) => (results[e.id]?.best ?? 0) < PASS) ?? null;

/** Surahs to load for an exam: up to 5 from the focus and 3 more from the rest of the scope. */
export function examSurahs(e: Exam, r: () => number = Math.random): number[] {
  const surahs = (keys: string[]) => [...new Set(keys.map((k) => Number(k.split(":")[0])))].sort(() => r() - 0.5);
  const focus = surahs(e.focus).slice(0, 5);
  const rest = surahs(e.scope).filter((s) => !focus.includes(s)).slice(0, 3);
  return [...focus, ...rest];
}
