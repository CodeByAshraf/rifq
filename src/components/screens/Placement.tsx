import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { IconCheck, IconNext, IconPrev } from "@/components/art/Icons";
import { AppShell } from "@/components/shell/AppShell";
import { Button, Card } from "@/components/ui";
import { QuizQuestion } from "@/components/quiz/QuizQuestion";
import { ammaUnits, firstUnknown, juzUnits, levelLabel, passedUnit, placeVerses, questionsPerUnit, surahUnits, type Order, type Unit } from "@/lib/placement";
import { buildQuiz, type Question } from "@/lib/quiz";
import { loadSurah, surahMeta, SURAHS, toArabicDigits } from "@/lib/quran";
import { useRouter } from "@/lib/router";
import { actions, useChild } from "@/lib/store";

type Known = "none" | "some" | "amma" | "more";
const STEPS = ["known", "pick", "check", "order", "daily", "done"] as const;
type Step = (typeof STEPS)[number];

const AMMA = [1, ...Array.from({ length: 37 }, (_, i) => 114 - i)];
const DAILY = [1, 3, 5, 10];

/** «حدّد مستواك»: a few questions decide where memorizing starts. */
export function Placement() {
  const router = useRouter();
  const { child, data } = useChild();
  const [step, setStep] = useState<Step>("known");
  const [known, setKnown] = useState<Known | null>(null);
  const [surahs, setSurahs] = useState<number[]>([]);
  const [juz, setJuz] = useState<number[]>([30]);
  const [order, setOrder] = useState<Order>(child.order ?? "reverse");
  const [daily, setDaily] = useState(child.dailyVerses ?? 3);
  const [questions, setQuestions] = useState<{ q: Question; unit: number }[] | null>(null);
  const [qi, setQi] = useState(0);
  /** Right answers per unit. */
  const [rights, setRights] = useState<number[]>([]);

  /** What the learner says they know, in parts that are checked one by one. */
  const units: Unit[] = useMemo(() => {
    if (known === "amma") return ammaUnits();
    if (known === "some") return surahUnits(surahs);
    if (known === "more") return juzUnits(juz);
    return [];
  }, [known, surahs, juz]);

  // Questions on every part, from the verified text: a few surahs of each part are loaded.
  useEffect(() => {
    if (step !== "check") return;
    let alive = true;
    setQuestions(null);
    const per = questionsPerUnit(units.length);
    const sample = units.map((u) => {
      const ok = u.surahs.filter((s) => SURAHS[s - 1].verses >= 4);
      return [...ok].sort(() => Math.random() - 0.5).slice(0, 2);
    });
    Promise.all([...new Set(sample.flat())].map(loadSurah))
      .then((list) => {
        if (!alive) return;
        const texts: Record<string, string> = {};
        for (const s of list) for (const v of s.verses) texts[`${s.id}:${v.id}`] = v.text;
        const qs = units.flatMap((u, i) => {
          const mine = new Set(sample[i]);
          const keys = u.verses.filter((k) => mine.has(Number(k.split(":")[0])));
          return buildQuiz(keys, texts, per, ["next", "missing", "prev"]).map((q) => ({ q, unit: i }));
        });
        setQuestions(qs);
        setQi(0);
        setRights(units.map(() => 0));
      })
      .catch(() => alive && setQuestions([]));
    return () => {
      alive = false;
    };
  }, [step, units]);

  const total = questions?.length ?? 0;
  const right = rights.reduce((a, b) => a + b, 0);
  /** Each part with whether it went well (a part without questions counts as fine). */
  const parts = useMemo(
    () => units.map((u, i) => ({ known: u.verses, passed: passedUnit(rights[i] ?? 0, questions?.filter((x) => x.unit === i).length ?? 0) })),
    [units, rights, questions],
  );
  const weak = units.filter((_, i) => !parts[i].passed);
  const after = useMemo(() => parts.reduce((v, p) => placeVerses(v, p.known, p.passed), data.verses), [data.verses, parts]);
  const start = firstUnknown(after, order);
  const count = Object.values(after).filter((v) => v.state !== "not_started").length;

  const go = (s: Step) => setStep(s);
  const back = () => {
    const i = STEPS.indexOf(step);
    if (step === "order" && known === "none") return go("known");
    if (step === "order" && known === "amma") return go("known");
    if (step === "check" && known === "amma") return go("known");
    if (step === "order" && total > 0) return go("known"); // the check is not taken twice
    go(STEPS[Math.max(0, i - 1)]);
  };
  const pickKnown = (k: Known) => {
    setKnown(k);
    if (k === "none") go("order");
    else if (k === "amma") go("check");
    else go("pick");
  };
  const answer = (ok: boolean) => {
    if (!questions) return;
    const u = questions[qi].unit;
    if (ok) setRights((r) => r.map((n, i) => (i === u ? n + 1 : n)));
    if (qi + 1 < questions.length) setQi(qi + 1);
    else go("order");
  };
  const finish = () => {
    actions.placeLevel({ parts, order, dailyVerses: daily });
    router.push("/memorize");
  };

  return (
    <AppShell>
      <p className="text-sm font-bold text-teal-600">{child.name}</p>
      <h1 className="font-display text-4xl font-extrabold">حدّد مستواك</h1>
      <p className="mt-2 text-ink-500">أسئلةٌ قليلة، ونبدأ الحفظ من حيث تقف، لا من الصفر.</p>
      <div className="mt-4 flex gap-1.5" aria-hidden>
        {STEPS.map((s) => (
          <span key={s} className={`h-2 flex-1 rounded-full ${STEPS.indexOf(s) <= STEPS.indexOf(step) ? "bg-teal-500" : "bg-cream-200"}`} />
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={{ duration: 0.2 }}>
          {step === "known" && (
            <Card className="mt-6 p-5">
              <h2 className="font-display text-2xl font-extrabold">ماذا تحفظ من القرآن؟</h2>
              <div className="mt-4 grid gap-3">
                {(
                  [
                    ["none", "لا شيء بعد", "نبدأ معًا من الفاتحة"],
                    ["some", "بعض السور القصيرة", "تختار السور التي تحفظها"],
                    ["amma", "جزء عمّ كاملًا", "مع سورة الفاتحة"],
                    ["more", "أكثر من جزء", "تختار الأجزاء التي تحفظها"],
                  ] as [Known, string, string][]
                ).map(([k, t, s]) => (
                  <button key={k} onClick={() => pickKnown(k)} className={`card-3d flex items-center justify-between p-4 text-right ${known === k ? "ring-4 ring-teal-400" : ""}`}>
                    <span>
                      <span className="block font-display text-xl font-extrabold">{t}</span>
                      <span className="block text-sm text-ink-500">{s}</span>
                    </span>
                    <IconNext size={20} className="text-ink-300" />
                  </button>
                ))}
              </div>
            </Card>
          )}

          {step === "pick" && known === "some" && (
            <Card className="mt-6 p-5">
              <h2 className="font-display text-2xl font-extrabold">اختر السور التي تحفظها</h2>
              <p className="text-sm text-ink-500">الفاتحة وسور جزء عمّ. اختر ما تحفظه كاملًا.</p>
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {AMMA.map((s) => {
                  const on = surahs.includes(s);
                  return (
                    <button
                      key={s}
                      onClick={() => setSurahs(on ? surahs.filter((x) => x !== s) : [...surahs, s])}
                      className={`rounded-2xl px-2 py-3 font-display text-base font-bold ${on ? "bg-teal-500 text-white" : "bg-cream-100 text-ink-700"}`}
                    >
                      {surahMeta(s).name}
                    </button>
                  );
                })}
              </div>
              <Nav onBack={back} onNext={() => go("check")} disabled={!surahs.length} />
            </Card>
          )}

          {step === "pick" && known === "more" && (
            <Card className="mt-6 p-5">
              <h2 className="font-display text-2xl font-extrabold">اختر الأجزاء التي تحفظها</h2>
              <p className="text-sm text-ink-500">الجزء ٣٠ هو جزء عمّ، و٢٩ جزء تبارك. الفاتحة محسوبة.</p>
              <div className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-6">
                {Array.from({ length: 30 }, (_, i) => 30 - i).map((j) => {
                  const on = juz.includes(j);
                  return (
                    <button
                      key={j}
                      onClick={() => setJuz(on ? juz.filter((x) => x !== j) : [...juz, j])}
                      aria-pressed={on}
                      aria-label={`الجزء ${j}`}
                      className={`rounded-2xl py-3 font-display text-lg font-extrabold ${on ? "bg-teal-500 text-white" : "bg-cream-100 text-ink-700"}`}
                    >
                      {toArabicDigits(j)}
                    </button>
                  );
                })}
              </div>
              <Nav onBack={back} onNext={() => go("check")} disabled={!juz.length} />
            </Card>
          )}

          {step === "check" && (
            <Card className="mt-6 p-5">
              <h2 className="font-display text-2xl font-extrabold">أسئلة خفيفة على ما تحفظ</h2>
              {!questions ? (
                <p className="mt-4 text-ink-500">نجهّز الأسئلة…</p>
              ) : questions.length === 0 ? (
                <>
                  <p className="mt-4 text-ink-500">لا توجد أسئلة مناسبة لما اخترت. نكمل.</p>
                  <Nav onBack={back} onNext={() => go("order")} />
                </>
              ) : (
                <>
                  <p className="mt-1 text-sm font-bold text-ink-500">
                    السؤال {toArabicDigits(qi + 1)} من {toArabicDigits(questions.length)} · {units[questions[qi].unit].label}
                  </p>
                  <div className="mt-3">
                    <QuizQuestion key={qi} q={questions[qi].q} onDone={answer} />
                  </div>
                  <button onClick={() => go("order")} className="mt-4 w-full text-center text-sm font-bold text-ink-500 underline">
                    تخطَّ الاختبار
                  </button>
                </>
              )}
            </Card>
          )}

          {step === "order" && (
            <Card className="mt-6 p-5">
              {total > 0 && (
                <div className={`mb-4 rounded-2xl p-4 ${weak.length === 0 ? "bg-mint-100" : "bg-sun-100"}`}>
                  <p className="font-display text-lg font-extrabold">
                    أجبت {toArabicDigits(right)} من {toArabicDigits(total)}
                  </p>
                  <p className="text-sm text-ink-500">
                    {weak.length === 0
                      ? "ما شاء الله! سنراجع ما تحفظه على مهلٍ خلال أسبوعين."
                      : weak.length === units.length
                        ? "سنراجع ما تحفظه أولًا خلال هذا الأسبوع حتى يثبت، ثم نكمل الجديد."
                        : `نراجع هذه أولًا هذا الأسبوع حتى تثبت: ${weak.map((u) => u.label).join("، ")}. والباقي ثابت ما شاء الله، نراجعه على مهل.`}
                  </p>
                </div>
              )}
              <h2 className="font-display text-2xl font-extrabold">من أين نكمل الحفظ؟</h2>
              <div className="mt-4 grid gap-3">
                {(
                  [
                    ["reverse", "من آخر المصحف", "جزء عمّ، ثم تبارك، ثم قد سمع… (الأسهل للأطفال)"],
                    ["forward", "من أول المصحف", "البقرة، ثم آل عمران…"],
                  ] as [Order, string, string][]
                ).map(([k, t, s]) => (
                  <button key={k} onClick={() => setOrder(k)} className={`card-3d p-4 text-right ${order === k ? "ring-4 ring-teal-400" : ""}`}>
                    <span className="block font-display text-xl font-extrabold">{t}</span>
                    <span className="block text-sm text-ink-500">{s}</span>
                  </button>
                ))}
              </div>
              <Nav onBack={back} onNext={() => go("daily")} />
            </Card>
          )}

          {step === "daily" && (
            <Card className="mt-6 p-5">
              <h2 className="font-display text-2xl font-extrabold">كم آيةً جديدة كل يوم؟</h2>
              <p className="text-sm text-ink-500">القليل الدائم خيرٌ من الكثير المنقطع.</p>
              <div className="mt-4 grid grid-cols-4 gap-2">
                {DAILY.map((n) => (
                  <button key={n} onClick={() => setDaily(n)} className={`rounded-2xl py-4 font-display text-2xl font-extrabold ${daily === n ? "bg-teal-500 text-white" : "bg-cream-100 text-ink-700"}`}>
                    {toArabicDigits(n)}
                  </button>
                ))}
              </div>
              <Nav onBack={back} onNext={() => go("done")} />
            </Card>
          )}

          {step === "done" && (
            <Card className="mt-6 p-6 text-center">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-mint-500 text-white">
                <IconCheck size={32} />
              </div>
              <div className="mt-3 text-sm font-bold text-ink-500">مستواك</div>
              <div className="font-display text-3xl font-extrabold text-teal-700">{levelLabel(count)}</div>
              {count > 0 && <div className="text-ink-500">{toArabicDigits(count)} آية في رصيدك للمراجعة</div>}
              <div className="mt-4 rounded-2xl bg-cream-100 p-4">
                <div className="text-sm font-bold text-ink-500">نبدأ الحفظ الجديد من</div>
                <div className="font-display text-2xl font-extrabold">
                  سورة {SURAHS[start.surah - 1].name}، الآية {toArabicDigits(start.ayah)}
                </div>
                <div className="text-sm text-ink-500">{toArabicDigits(daily)} {daily === 1 ? "آية" : daily <= 10 ? "آيات" : "آية"} كل يوم</div>
              </div>
              <Button size="lg" className="mt-5 w-full" onClick={finish}>
                ابدأ الحفظ
              </Button>
              <button onClick={back} className="mt-3 text-sm font-bold text-ink-500 underline">
                رجوع
              </button>
            </Card>
          )}
        </motion.div>
      </AnimatePresence>
    </AppShell>
  );
}

function Nav({ onBack, onNext, disabled }: { onBack: () => void; onNext: () => void; disabled?: boolean }) {
  return (
    <div className="mt-6 flex items-center justify-between">
      <Button tone="white" size="sm" onClick={onBack}>
        <IconPrev size={18} /> رجوع
      </Button>
      <Button onClick={onNext} disabled={disabled}>
        التالي <IconNext size={18} />
      </Button>
    </div>
  );
}
