import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { IconStar } from "@/components/art/Icons";
import { MagdyImage } from "@/components/art/Magdy";
import { QuizQuestion } from "@/components/quiz/QuizQuestion";
import { AppShell } from "@/components/shell/AppShell";
import { Button, Card, LinkButton, ProgressBar, SpeechBubble } from "@/components/ui";
import { examStars, examSurahs, openExams, PASS, STAGE, suggestedExam, type Exam } from "@/lib/exams";
import { playSfx } from "@/lib/fx";
import { learnedTotal } from "@/lib/learning";
import { loadSurah, toArabicDigits } from "@/lib/quran";
import { buildQuiz, type Question } from "@/lib/quiz";
import { actions, useChild } from "@/lib/store";

type Phase = { at: "list" } | { at: "intro"; exam: Exam } | { at: "run"; exam: Exam } | { at: "done"; exam: Exam; right: number; total: number; wrong: number };

/** «اختبارات الحفظ»: comprehensive but gentle checks, unlocked by what was memorized. */
export function Exams() {
  const { data } = useChild();
  const [phase, setPhase] = useState<Phase>({ at: "list" });
  const exams = useMemo(() => openExams(data.verses), [data.verses]);
  const next = useMemo(() => suggestedExam(data.verses, data.exams), [data.verses, data.exams]);

  if (phase.at === "intro") return <Intro exam={phase.exam} onStart={() => setPhase({ at: "run", exam: phase.exam })} onBack={() => setPhase({ at: "list" })} />;
  if (phase.at === "run")
    return (
      <Run
        exam={phase.exam}
        onQuit={() => setPhase({ at: "list" })}
        onFinish={(right, total, wrong) => {
          actions.finishExam(phase.exam.id, right, total, wrong);
          setPhase({ at: "done", exam: phase.exam, right, total, wrong: new Set(wrong).size });
        }}
      />
    );
  if (phase.at === "done") return <Done {...phase} onAgain={() => setPhase({ at: "intro", exam: phase.exam })} onList={() => setPhase({ at: "list" })} />;

  const learned = learnedTotal(data.verses);
  const toFirst = STAGE - (learned % STAGE);
  return (
    <AppShell>
      <h1 className="font-display text-4xl font-extrabold">اختبارات الحفظ</h1>
      <p className="mt-1 text-ink-500">لعبة مراجعة ممتعة: بلا وقت، وبلا رسوب. كلّ محاولة لها نجمة 🌟</p>

      {exams.length === 0 ? (
        <Card className="mt-6 p-6 text-center">
          <MagdyImage size={120} className="mx-auto" />
          <p className="mt-3 font-display text-xl font-extrabold">أوّل اختبار بعد {toArabicDigits(STAGE)} آية!</p>
          <ProgressBar value={learned / STAGE} tone="mint" className="mt-3" label="التقدّم نحو أوّل اختبار" />
          <p className="mt-2 text-ink-500">باقي {toArabicDigits(toFirst)} آية. هيّا نحفظ!</p>
          <LinkButton href="/memorize" className="mt-4">
            إلى الحفظ
          </LinkButton>
        </Card>
      ) : (
        <div className="mt-6 grid gap-3">
          {exams.map((e) => {
            const r = data.exams?.[e.id];
            const passed = (r?.best ?? 0) >= PASS;
            return (
              <button
                key={e.id}
                onClick={() => setPhase({ at: "intro", exam: e })}
                className={`card-3d flex items-center gap-4 p-4 text-right ${next?.id === e.id ? "ring-4 ring-sun-300" : ""}`}
              >
                <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl text-2xl ${passed ? "bg-mint-100" : "bg-sun-100"}`}>{passed ? "🏅" : "📝"}</span>
                <span className="flex-1">
                  <span className="block font-display text-xl font-extrabold">{e.title}</span>
                  <span className="block text-sm text-ink-500">
                    {questions(e.count)}{r ? ` · أفضل نتيجة ${toArabicDigits(r.best)}٪` : next?.id === e.id ? " · جاهز لك الآن!" : ""}
                  </span>
                </span>
                {r && <Stars n={r.stars} size={18} />}
              </button>
            );
          })}
          {learned % STAGE !== 0 && (
            <p className="text-center text-sm text-ink-500">
              الاختبار التالي بعد {toArabicDigits(toFirst)} آية جديدة
            </p>
          )}
        </div>
      )}
    </AppShell>
  );
}

/** "١٠ أسئلة", "١٢ سؤالًا" (Arabic counted-noun agreement). */
const questions = (n: number) => `${toArabicDigits(n)} ${n >= 3 && n <= 10 ? "أسئلة" : "سؤالًا"}`;

function Stars({ n, size = 28 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n} من ٣ نجوم`}>
      {[1, 2, 3].map((i) => (
        <IconStar key={i} filled={i <= n} size={size} className={i <= n ? "text-sun-500" : "text-cream-200"} />
      ))}
    </span>
  );
}

function Intro({ exam, onStart, onBack }: { exam: Exam; onStart: () => void; onBack: () => void }) {
  return (
    <AppShell>
      <Card className="mx-auto mt-4 max-w-lg p-6 text-center">
        <MagdyImage size={130} className="mx-auto" />
        <SpeechBubble className="mt-3">هيّا نلعب لعبة المراجعة! خُذ راحتك، لا يوجد وقت. وإن أخطأت فلا بأس، سنراجعها معًا 💚</SpeechBubble>
        <h1 className="mt-4 font-display text-3xl font-extrabold">{exam.title}</h1>
        <ul className="mx-auto mt-3 max-w-xs space-y-1 text-right text-ink-700">
          <li>🧩 أكمل الآية، والكلمة المخفيّة</li>
          <li>🔢 رتّب الآيات</li>
          <li>📖 من أيّ سورة؟</li>
          <li>🎧 تستطيع سماع الآية بصوت القارئ</li>
        </ul>
        <Button size="lg" className="mt-5 w-full" onClick={onStart}>
          ابدأ ({questions(exam.count)})
        </Button>
        <button onClick={onBack} className="mt-3 text-sm font-bold text-ink-500 underline">
          رجوع
        </button>
      </Card>
    </AppShell>
  );
}

function Run({ exam, onQuit, onFinish }: { exam: Exam; onQuit: () => void; onFinish: (right: number, total: number, wrong: string[]) => void }) {
  const [qs, setQs] = useState<Question[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [i, setI] = useState(0);
  const [right, setRight] = useState(0);
  const [wrong, setWrong] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    const surahs = examSurahs(exam);
    Promise.all(surahs.map(loadSurah))
      .then((list) => {
        if (!alive) return;
        const texts: Record<string, string> = {};
        for (const s of list) for (const v of s.verses) texts[`${s.id}:${v.id}`] = v.text;
        const loaded = new Set(surahs);
        const inLoaded = (keys: string[]) => keys.filter((k) => loaded.has(Number(k.split(":")[0])));
        const scope = inLoaded(exam.scope);
        const focus = new Set(inLoaded(exam.focus));
        const rest = scope.filter((k) => !focus.has(k));
        const nFocus = rest.length ? Math.round(exam.count * 0.6) : exam.count;
        const a = buildQuiz(scope, texts, nFocus, exam.kinds, Math.random, [...focus]);
        const b = buildQuiz(scope, texts, exam.count - a.length, exam.kinds, Math.random, rest.length ? rest : [...focus]);
        const seen = new Set(a.map((q) => `${q.kind}${q.surah}:${q.ayah}`));
        // Interleave newer and older verses; each list already rotates through the kinds.
        const older = b.filter((q) => !seen.has(`${q.kind}${q.surah}:${q.ayah}`));
        const mixed: Question[] = [];
        for (let n = 0; n < Math.max(a.length, older.length); n++) {
          if (a[n]) mixed.push(a[n]);
          if (older[n]) mixed.push(older[n]);
        }
        setQs(mixed);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [exam]);

  if (failed || (qs && qs.length === 0))
    return (
      <AppShell>
        <Card className="mt-6 p-6 text-center">
          <p className="font-display text-xl font-extrabold">تعذّر تجهيز الاختبار</p>
          <p className="mt-1 text-ink-500">تأكّد من الاتصال بالإنترنت ثم حاول مرة أخرى.</p>
          <Button className="mt-4" onClick={onQuit}>
            رجوع
          </Button>
        </Card>
      </AppShell>
    );

  return (
    <AppShell>
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-extrabold">{exam.title}</h1>
        <button onClick={onQuit} className="text-sm font-bold text-ink-500 underline">
          إنهاء
        </button>
      </div>
      {/* The path: one dot per question, filled as the learner goes. */}
      {qs && (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label={`السؤال ${i + 1} من ${qs.length}`}>
          {qs.map((_, n) => (
            <span key={n} className={`h-3 flex-1 rounded-full ${n < i ? "bg-mint-500" : n === i ? "bg-sun-400" : "bg-cream-200"}`} />
          ))}
        </div>
      )}
      <Card className="mt-4 p-5">
        {!qs ? (
          <p className="text-ink-500">نجهّز الأسئلة…</p>
        ) : (
          <QuizQuestion
            key={i}
            q={qs[i]}
            onDone={(ok) => {
              const r = right + (ok ? 1 : 0);
              const w = ok ? wrong : [...wrong, ...qs[i].tests];
              setRight(r);
              setWrong(w);
              if (i + 1 < qs.length) setI(i + 1);
              else onFinish(r, qs.length, w);
            }}
          />
        )}
      </Card>
    </AppShell>
  );
}

function Done({ exam, right, total, wrong, onAgain, onList }: { exam: Exam; right: number; total: number; wrong: number; onAgain: () => void; onList: () => void }) {
  const pct = Math.round((100 * right) / total);
  const stars = examStars(pct);
  const passed = pct >= PASS;
  useEffect(() => playSfx(passed ? "win" : "correct"), [passed]);
  return (
    <AppShell>
      <Card className="mx-auto mt-4 max-w-lg p-6 text-center">
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", bounce: 0.5 }}>
          <Stars n={stars} size={48} />
        </motion.div>
        <h1 className="mt-3 font-display text-3xl font-extrabold">{passed ? "ما شاء الله! نجحت 🎉" : "أحسنت المحاولة! 💪"}</h1>
        <p className="mt-1 font-display text-xl text-ink-700">
          {toArabicDigits(right)} من {toArabicDigits(total)} · {toArabicDigits(pct)}٪
        </p>
        <p className="mt-3 text-ink-500">
          {passed
            ? `اجتزت «${exam.title}»، وشهادتك تنتظرك في «شهاداتي».`
            : `تحتاج إلى ${toArabicDigits(PASS)}٪ لتنال الشهادة. راجع قليلًا وجرّب مرة أخرى، أنت تقدر!`}
        </p>
        {wrong > 0 && <p className="mt-2 rounded-2xl bg-sky-100 p-3 text-sm font-bold text-sky-700">أضفنا {toArabicDigits(wrong)} آية إلى مراجعتك حتى تثبت بإذن الله.</p>}
        <div className="mt-5 grid gap-2">
          {wrong > 0 && <LinkButton href="/revision" tone="sun">إلى المراجعة</LinkButton>}
          <Button tone={wrong > 0 ? "white" : "teal"} onClick={onAgain}>
            اختبار جديد بأسئلة أخرى
          </Button>
          <button onClick={onList} className="text-sm font-bold text-ink-500 underline">
            كلّ الاختبارات
          </button>
        </div>
      </Card>
    </AppShell>
  );
}
