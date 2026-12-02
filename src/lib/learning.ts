import { STATIONS } from "@/data/journey";
import { surahMeta } from "@/lib/quran";
import { isDue } from "@/lib/srs";
import { firstUnknown, type Order } from "@/lib/placement";
import { surahProgress, today, type ActivityEntry, type ChildData, type VerseProgress } from "@/lib/store";
import { dayOf, dayOffset } from "@/lib/dates";

/** First verse, in the learner's order, not started yet. The default order follows the journey
 *  (Al-Fatiha, then Juz' Amma from An-Nas) and goes on past it through the whole Quran. */
export function nextVerseToLearn(verses: Record<string, VerseProgress>, order: Order = "reverse") {
  return firstUnknown(verses, order);
}

export function dueVerses(verses: Record<string, VerseProgress>) {
  const t = today();
  return Object.entries(verses)
    .filter(([, v]) => v.state !== "not_started" && isDue(v, t))
    .map(([k, v]) => {
      const [surah, ayah] = k.split(":").map(Number);
      return { surah, ayah, v };
    })
    .sort((a, b) => (a.v.state === "needs_revision" ? -1 : 0) - (b.v.state === "needs_revision" ? -1 : 0) || a.v.due.localeCompare(b.v.due));
}

export function stationStatus(verses: Record<string, VerseProgress>) {
  let unlockedNext = true;
  return STATIONS.map((st) => {
    const p = surahProgress(verses, st.surah, surahMeta(st.surah).verses);
    const done = p.learned === p.total;
    const status: "done" | "current" | "locked" = done ? "done" : unlockedNext ? "current" : "locked";
    if (!done) unlockedNext = false;
    return { ...st, ...p, status };
  });
}

const sameDay = (iso: string, day: string) => dayOf(iso) === day;

export function dailyMissions(d: ChildData) {
  const t = today();
  const todays = d.activity.filter((a) => sameDay(a.at, t));
  const has = (k: ActivityEntry["kind"]) => todays.some((a) => a.kind === k);
  return [
    { id: "memorize", label: "احفظ آيةً جديدة", done: has("memorize"), href: "/memorize", stars: 5 },
    { id: "revise", label: "راجع آياتك", done: has("revise"), href: "/revision", stars: 3 },
    { id: "play", label: "العب لعبةً تعليمية", done: has("game") || has("lesson"), href: "/play", stars: 2 },
  ];
}

export function learnedTotal(verses: Record<string, VerseProgress>) {
  return Object.values(verses).filter((v) => v.state !== "not_started").length;
}

export function relativeDay(iso: string) {
  const d = dayOf(iso);
  if (d === today()) return "اليوم";
  if (d === dayOffset(-1)) return "أمس";
  return new Date(iso).toLocaleDateString("ar-EG", { day: "numeric", month: "long" });
}
