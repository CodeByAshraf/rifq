import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { IconNext, IconVolume } from "@/components/art/Icons";
import { Button } from "@/components/ui";
import { playSfx } from "@/lib/fx";
import { useRecitation } from "@/lib/player";
import { surahMeta, toArabicDigits } from "@/lib/quran";
import { isRight, type Question } from "@/lib/quiz";

const ASK: Record<Question["kind"], string> = {
  next: "ما الآية التي تأتي بعد هذه؟",
  prev: "ما الآية التي تأتي قبل هذه؟",
  missing: "ما الكلمة المخفيّة؟",
  surah: "من أيّ سورةٍ هذه الآية؟",
  order: "رتّب الآيات كما في المصحف: اضغط الأولى، ثم الثانية، ثم الثالثة",
};
const PRAISE = ["أحسنت! 🌟", "ما شاء الله! ✨", "رائع! 🎉", "بارك الله فيك! 💚", "ممتاز! ⭐"];

/**
 * One memorization question (src/lib/quiz.ts), kind and calm: no timer, a wrong answer just shows
 * the right one, and the verse can be heard (human recitation) before or after answering, as
 * long as hearing it does not give the answer away.
 */
export function QuizQuestion({ q, onDone, showSurah = true }: { q: Question; onDone: (right: boolean) => void; showSurah?: boolean }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [taps, setTaps] = useState<number[]>([]);
  const rec = useRecitation();
  const praise = useMemo(() => PRAISE[Math.floor(Math.random() * PRAISE.length)], []);
  useEffect(() => rec.stop, [rec.stop]);

  const answered = q.kind === "order" ? taps.length === 3 : chosen !== null;
  const right = answered && isRight(q, q.kind === "order" ? taps : chosen!);

  useEffect(() => {
    if (answered) playSfx(right ? "correct" : "wrong");
  }, [answered, right]);

  // Before answering, only what does not reveal the answer; afterwards, the verses in question.
  const listen = () => {
    if (rec.playing) return rec.stop();
    const [from, to] = !answered ? [q.ayah, q.ayah] : q.kind === "order" ? [q.ayah, q.ayah + 2] : q.kind === "next" ? [q.ayah, q.ayah + 1] : q.kind === "prev" ? [q.ayah - 1, q.ayah] : [q.ayah, q.ayah];
    rec.play({ surah: q.surah, from, to, repeatEach: 1, repeatGroup: 1 });
  };
  const canListen = answered || q.kind === "next" || q.kind === "prev";

  return (
    <div>
      <p className="font-display text-xl font-extrabold text-ink-900">{ASK[q.kind]}</p>
      {showSurah && q.kind !== "surah" && <p className="text-sm font-bold text-ink-500">سورة {surahMeta(q.surah).name}</p>}

      {q.kind === "missing" ? (
        <div className="quran mt-3 rounded-2xl bg-cream-100 p-4 text-center text-2xl leading-[2.3]">
          {q.before}{" "}
          <span className={`inline-block min-w-20 rounded-xl px-2 ${answered ? "bg-mint-100 text-mint-700" : "border-b-4 border-dashed border-teal-400 text-teal-500"}`}>
            {answered ? q.options[q.answer] : "؟"}
          </span>{" "}
          {q.after}
        </div>
      ) : q.kind !== "order" ? (
        <div className="quran mt-3 rounded-2xl bg-cream-100 p-4 text-center text-2xl leading-[2.3]">{q.prompt}</div>
      ) : null}

      {canListen && (
        <button onClick={listen} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1.5 text-sm font-bold text-sky-600">
          <IconVolume size={16} /> {rec.playing ? "إيقاف" : answered ? "استمع للآيات" : "استمع للآية"}
        </button>
      )}

      {q.kind === "order" ? (
        <div className="mt-3 grid gap-2">
          {q.items.map((t, i) => {
            const at = taps.indexOf(i);
            const good = answered && q.order[at] === i;
            return (
              <button
                key={i}
                disabled={answered || at >= 0}
                onClick={() => setTaps([...taps, i])}
                className={`quran flex items-center gap-3 rounded-2xl p-3 text-right text-xl leading-[2] ring-2 transition ${
                  answered ? (good ? "bg-mint-100 ring-mint-400" : "bg-sun-100 ring-sun-300") : at >= 0 ? "bg-teal-50 ring-teal-400" : "bg-white ring-cream-200"
                }`}
              >
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full font-display text-lg font-extrabold ${at >= 0 ? "bg-teal-500 text-white" : "bg-cream-200 text-ink-300"}`}>
                  {at >= 0 ? toArabicDigits(at + 1) : "·"}
                </span>
                <span className="flex-1">{t}</span>
                {answered && !good && <span className="font-display text-sm font-bold text-ink-500">({toArabicDigits(q.order.indexOf(i) + 1)})</span>}
              </button>
            );
          })}
          {!answered && taps.length > 0 && (
            <button onClick={() => setTaps([])} className="text-sm font-bold text-ink-500 underline">
              ابدأ الترتيب من جديد
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3 grid gap-2">
          {q.options.map((o, i) => {
            const show = answered && (i === q.answer || i === chosen);
            const ok = i === q.answer;
            return (
              <button
                key={i}
                disabled={answered}
                onClick={() => setChosen(i)}
                className={`${q.kind === "surah" ? "font-display font-extrabold" : "quran"} rounded-2xl p-3 text-center text-xl leading-[2] ring-2 transition ${
                  show ? (ok ? "bg-mint-100 ring-mint-400" : "bg-sun-100 ring-sun-300") : "bg-white ring-cream-200"
                }`}
              >
                {q.kind === "surah" ? `سورة ${o}` : o}
              </button>
            );
          })}
        </div>
      )}

      {answered && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`mt-4 rounded-2xl p-3 text-center ${right ? "bg-mint-100" : "bg-sun-100"}`}>
          <p className="font-display text-lg font-extrabold">{right ? praise : "لا بأس، تعلّمنا شيئًا 💛"}</p>
          {!right && <p className="text-sm text-ink-700">{q.kind === "order" ? "الأرقام بين القوسين هي الترتيب الصحيح." : "الإجابة الصحيحة باللون الأخضر، وسنراجعها معًا."}</p>}
          <Button size="lg" className="mt-3 w-full" onClick={() => onDone(right)}>
            التالي <IconNext size={18} />
          </Button>
        </motion.div>
      )}
    </div>
  );
}
