/**
 * Memorization questions built only from the verified Quran text: every string shown is a whole
 * verse, the opening words of a verse, or a single whole word, unchanged (only stop/sajdah signs
 * are dropped from a lone word shown as an option). Nothing is ever paraphrased or generated.
 * Used by «حدّد مستواك» and the exams. Pure functions, tested in scripts/test-validation.mjs.
 */
import { SURAHS } from "@/lib/quran";

export type QuizKind = "next" | "prev" | "missing" | "surah" | "order";

interface Base {
  kind: QuizKind;
  surah: number;
  ayah: number;
  /** Verses this question tests; a wrong answer sends them back to revision. */
  tests: string[];
}
interface ChoiceQuestion extends Base {
  kind: "next" | "prev" | "surah" | "missing";
  /** next/prev/surah: the verse shown. missing: empty (the verse is before + gap + after). */
  prompt: string;
  /** missing: the text before and after the hidden word. */
  before?: string;
  after?: string;
  options: string[];
  answer: number;
}
interface OrderQuestion extends Base {
  kind: "order";
  /** Consecutive verses, shuffled. */
  items: string[];
  /** Item indices in the right order. */
  order: number[];
}
export type Question = ChoiceQuestion | OrderQuestion;

type Texts = Record<string, string>;
type Rnd = () => number;

const key = (s: number, a: number) => `${s}:${a}`;
const parse = (k: string) => k.split(":").map(Number) as [number, number];
const pick = <T>(arr: T[], r: Rnd) => arr[Math.floor(r() * arr.length)];
function shuffle<T>(arr: T[], r: Rnd): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Letters only (no diacritics or signs, alef forms unified): to tell options apart. */
/** @public (tests) */
export function skeleton(t: string): string {
  return t
    .replace(/[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿـ]/g, "")
    .replace(/[ٱأإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

/** A word shown alone: without the stop, rub' and sajdah signs that follow or precede it. */
const bareWord = (w: string) => w.replace(/[ۖ-ۜ۞۩]/g, "");

const opening = (t: string, n = 5) => {
  const w = t.split(" ");
  return w.length > n ? `${w.slice(0, n).join(" ")} …` : t;
};

/** Verses whose text appears more than once in their surah (e.g. the refrain of Ar-Rahman):
 *  "what comes next/before" would have more than one right answer. */
function repeated(s: number, texts: Texts): Set<string> {
  const seen = new Map<string, number>();
  for (let a = 1; a <= SURAHS[s - 1].verses; a++) {
    const t = texts[key(s, a)];
    if (t) seen.set(skeleton(t), (seen.get(skeleton(t)) ?? 0) + 1);
  }
  return new Set([...seen].filter(([, n]) => n > 1).map(([t]) => t));
}

/** Wrong openings from other verses of the same surah, unlike the right one and each other. */
function otherOpenings(s: number, skip: number[], right: string, texts: Texts): string[] {
  const out: string[] = [];
  const seen = new Set([skeleton(right)]);
  for (let x = 1; x <= SURAHS[s - 1].verses; x++) {
    const t = texts[key(s, x)];
    if (!t || skip.includes(x)) continue;
    const o = opening(t);
    if (seen.has(skeleton(o))) continue;
    seen.add(skeleton(o));
    out.push(o);
  }
  return out;
}

function choice(base: Omit<ChoiceQuestion, "options" | "answer">, right: string, pool: string[], r: Rnd): ChoiceQuestion | null {
  if (pool.length < 2) return null;
  const wrong = shuffle(pool, r).slice(0, 2);
  const options = shuffle([right, ...wrong], r);
  return { ...base, options, answer: options.indexOf(right) };
}

/** «ما الآية التي بعدها؟» (next) or «ما الآية التي قبلها؟» (prev), about the verse `k`. */
function nextPrev(kind: "next" | "prev", k: string, texts: Texts, r: Rnd): ChoiceQuestion | null {
  const [s, a] = parse(k);
  const b = kind === "next" ? a + 1 : a - 1;
  const t = texts[k];
  const tb = texts[key(s, b)];
  if (!t || !tb || SURAHS[s - 1].verses < 4) return null;
  if (repeated(s, texts).has(skeleton(t))) return null;
  const right = opening(tb);
  return choice({ kind, surah: s, ayah: a, tests: [k, key(s, b)], prompt: t }, right, otherOpenings(s, [a, b], right, texts), r);
}

/** «أكمل الكلمة الناقصة»: one word of the verse hidden; two other words of the surah as decoys. */
function missing(k: string, texts: Texts, r: Rnd): ChoiceQuestion | null {
  const [s, a] = parse(k);
  const t = texts[k];
  if (!t) return null;
  const words = t.split(" ");
  if (words.length < 4) return null;
  // Hide a distinctive word: at least 4 letters, and not repeated elsewhere in the verse.
  const sk = words.map((w) => skeleton(w));
  const candidates = words.map((_, i) => i).filter((i) => sk[i].length >= 4 && sk.filter((x) => x === sk[i]).length === 1);
  if (!candidates.length) return null;
  const i = pick(candidates, r);
  const right = bareWord(words[i]);
  const decoys = new Map<string, string>();
  for (let x = 1; x <= SURAHS[s - 1].verses; x++) {
    for (const w of (texts[key(s, x)] ?? "").split(" ")) {
      const ws = skeleton(w);
      // A decoy must differ from every word of this verse, so it can never fit the gap.
      if (ws.length >= 4 && !sk.includes(ws) && !decoys.has(ws)) decoys.set(ws, bareWord(w));
    }
  }
  return choice(
    { kind: "missing", surah: s, ayah: a, tests: [k], prompt: "", before: words.slice(0, i).join(" "), after: words.slice(i + 1).join(" ") },
    right,
    [...decoys.values()],
    r,
  );
}

/** «من أيّ سورة هذه الآية؟»: needs at least three surahs in the scope. */
function whichSurah(k: string, texts: Texts, scope: number[], r: Rnd): ChoiceQuestion | null {
  const [s, a] = parse(k);
  const t = texts[k];
  if (!t || t.split(" ").length < 4) return null;
  const others = scope.filter((x) => x !== s);
  if (others.length < 2) return null;
  // The verse must not also open a verse of a decoy surah (a few verses recur across surahs).
  const head = skeleton(opening(t, 4));
  const clean = others.filter((o) => {
    for (let x = 1; x <= SURAHS[o - 1].verses; x++) if (texts[key(o, x)] && skeleton(texts[key(o, x)]).startsWith(head.replace(" …", ""))) return false;
    return true;
  });
  const right = SURAHS[s - 1].name;
  return choice({ kind: "surah", surah: s, ayah: a, tests: [k], prompt: t }, right, clean.map((o) => SURAHS[o - 1].name), r);
}

/** «رتّب الآيات»: three consecutive verses starting at `k`, shuffled. */
function orderQ(k: string, texts: Texts, r: Rnd): OrderQuestion | null {
  const [s, a] = parse(k);
  const keys = [0, 1, 2].map((d) => key(s, a + d));
  const list = keys.map((x) => texts[x]);
  if (list.some((x) => !x)) return null;
  const shown = list.map((x) => opening(x, 7));
  if (new Set(shown.map(skeleton)).size < 3) return null;
  const perm = shuffle([0, 1, 2], r);
  if (perm.every((p, i) => p === i)) perm.reverse();
  const items = perm.map((p) => shown[p]);
  return { kind: "order", surah: s, ayah: a, tests: keys, items, order: [0, 1, 2].map((i) => perm.indexOf(i)) };
}

/** @public (tests) */
export function makeQuestion(kind: QuizKind, k: string, texts: Texts, scope: number[], r: Rnd = Math.random): Question | null {
  if (kind === "next" || kind === "prev") return nextPrev(kind, k, texts, r);
  if (kind === "missing") return missing(k, texts, r);
  if (kind === "surah") return whichSurah(k, texts, scope, r);
  return orderQ(k, texts, r);
}

/**
 * Up to `count` questions about the verses in `ask` (default: all of `keys`, the verses the learner
 * knows), rotating through `kinds`. Next/prev/order need the neighbouring verses to be known too.
 * A verse is asked about at most once.
 */
export function buildQuiz(keys: string[], texts: Texts, count: number, kinds: QuizKind[], r: Rnd = Math.random, ask: string[] = keys): Question[] {
  const known = new Set(keys.filter((k) => texts[k]));
  const scope = [...new Set([...known].map((k) => parse(k)[0]))];
  const fits = (kind: QuizKind, k: string) => {
    const [s, a] = parse(k);
    if (kind === "next") return known.has(key(s, a + 1));
    if (kind === "prev") return known.has(key(s, a - 1));
    if (kind === "order") return known.has(key(s, a + 1)) && known.has(key(s, a + 2));
    return true;
  };
  const out: Question[] = [];
  const used = new Set<string>();
  let turn = Math.floor(r() * kinds.length);
  for (const k of shuffle(ask.filter((k) => known.has(k)), r)) {
    if (out.length >= count) break;
    if (used.has(k)) continue;
    // Try the next kind in turn; if it does not fit this verse, the following ones.
    for (let t = 0; t < kinds.length; t++) {
      const kind = kinds[(turn + t) % kinds.length];
      const q = fits(kind, k) ? makeQuestion(kind, k, texts, scope, r) : null;
      if (!q || q.tests.some((x) => used.has(x))) continue;
      q.tests.forEach((x) => used.add(x));
      out.push(q);
      turn += t + 1;
      break;
    }
  }
  return out;
}

/** Whether a choice question was answered right, or an order question's taps were right. */
export const isRight = (q: Question, answer: number | number[]) =>
  q.kind === "order" ? Array.isArray(answer) && answer.join() === q.order.join() : answer === q.answer;
