import { motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { IconShield } from "@/components/art/Icons";
import { AppShell } from "@/components/shell/AppShell";
import { Link } from "@/components/shell/Link";
import { Button, Card } from "@/components/ui";
import { confirmWithPhoneLock, phoneLockAvailable } from "@/lib/biometric";
import { parseNumber } from "@/lib/fajr/challenges";
import { answerGate, bioEnabled, checkPin, gateQuestion, hasPin, lockRemaining, setBio, setPin, unlock } from "@/lib/parental-gate";
import { toArabicDigits } from "@/lib/quran";

type Mode = "pin" | "prove" | "new" | "confirm";

/**
 * Parents' corner door. With a PIN set: a big keypad, and a fingerprint/face button. First time
 * (or «نسيت الرمز»): the phone's lock confirms an adult (or a question on phones without one),
 * then the parent chooses a 4-digit PIN.
 */
export function ParentalGate({ onPass }: { onPass: () => void }) {
  const [mode, setMode] = useState<Mode>(() => (hasPin() ? "pin" : "prove"));
  const [phone, setPhone] = useState<{ any: boolean; biometry: boolean } | null>(null);
  const [first, setFirst] = useState("");
  const [useBio, setUseBio] = useState(true);
  const [msg, setMsg] = useState("");
  const tried = useRef(false);

  useEffect(() => void phoneLockAvailable().then(setPhone), []);

  const byPhone = useCallback(
    async (then: () => void) => {
      setMsg("");
      if (await confirmWithPhoneLock("للدخول إلى ركن الوالدين")) then();
      else setMsg("لم يتم التأكيد. جرّب مرة أخرى أو استخدم الرمز.");
    },
    [],
  );

  // A PIN and biometrics: offer the fingerprint/face prompt right away, once.
  useEffect(() => {
    if (mode !== "pin" || tried.current || !phone?.any || !bioEnabled()) return;
    tried.current = true;
    void byPhone(() => {
      unlock();
      onPass();
    });
  }, [mode, phone, byPhone, onPass]);

  return (
    <AppShell>
      <Card className="mx-auto mt-6 max-w-md p-6 text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-teal-100 text-teal-700">
          <IconShield size={34} />
        </div>
        <h1 className="mt-3 font-display text-3xl font-extrabold">ركن الوالدين</h1>

        {mode === "pin" && (
          <>
            <p className="mt-1 text-ink-500">اكتب رمز الوالدين</p>
            <PinPad
              onDone={async (pin) => {
                if (await checkPin(pin)) return onPass();
                const wait = lockRemaining();
                setMsg(wait > 0 ? `محاولات كثيرة. انتظر ${toArabicDigits(Math.ceil(wait / 1000))} ثانية.` : "الرمز غير صحيح.");
                return false;
              }}
            />
            {phone?.any && (
              <Button tone="white" className="mt-3 w-full" onClick={() => byPhone(() => (unlock(), onPass()))}>
                {phone.biometry ? "👆 بالبصمة أو الوجه" : "🔒 بقفل الهاتف"}
              </Button>
            )}
            <button onClick={() => (setMsg(""), setMode("prove"))} className="mx-auto mt-3 block text-sm font-bold text-ink-500 underline">
              نسيت الرمز؟
            </button>
          </>
        )}

        {mode === "prove" && (
          <>
            <p className="mt-1 text-ink-500">{hasPin() ? "لتغيير الرمز، أكّد أنك وليّ الأمر." : "أهلًا! لنضع رمزًا من ٤ أرقام لركن الوالدين."}</p>
            {phone === null ? (
              <p className="mt-4 text-ink-500">…</p>
            ) : phone.any ? (
              <Button size="lg" className="mt-5 w-full" onClick={() => byPhone(() => setMode("new"))}>
                {phone.biometry ? "👆 تأكيد بالبصمة أو الوجه" : "🔒 تأكيد بقفل الهاتف"}
              </Button>
            ) : (
              <AdultQuestion onPass={() => setMode("new")} />
            )}
            {hasPin() && (
              <button onClick={() => (setMsg(""), setMode("pin"))} className="mx-auto mt-3 block text-sm font-bold text-ink-500 underline">
                رجوع إلى الرمز
              </button>
            )}
          </>
        )}

        {mode === "new" && (
          <>
            <p className="mt-1 text-ink-500">اختر رمزًا من ٤ أرقام تتذكّره، ولا يعرفه الأطفال.</p>
            <PinPad
              onDone={(pin) => {
                setFirst(pin);
                setMode("confirm");
                return true;
              }}
            />
          </>
        )}

        {mode === "confirm" && (
          <>
            <p className="mt-1 text-ink-500">اكتب الرمز مرة أخرى للتأكيد</p>
            <PinPad
              onDone={async (pin) => {
                if (pin !== first) {
                  setMsg("الرمزان مختلفان. نبدأ من جديد.");
                  setMode("new");
                  return false;
                }
                await setPin(pin, useBio && Boolean(phone?.any));
                unlock();
                onPass();
                return true;
              }}
            />
            {phone?.any && (
              <label className="mt-3 flex items-center justify-center gap-2 text-sm font-bold text-ink-700">
                <input type="checkbox" checked={useBio} onChange={(e) => setUseBio(e.target.checked)} className="h-5 w-5 accent-teal-600" />
                {phone.biometry ? "الدخول بالبصمة أو الوجه أيضًا" : "الدخول بقفل الهاتف أيضًا"}
              </label>
            )}
          </>
        )}

        {msg && <p className="mt-3 text-sm font-bold text-coral-500">{msg}</p>}
        <Link href="/kids" className="mt-5 block font-bold text-teal-700">
          الرجوع إلى عالمي
        </Link>
      </Card>
    </AppShell>
  );
}

/** Four dots and a big keypad (0-9, delete). Calls onDone with the 4 digits. */
function PinPad({ onDone }: { onDone: (pin: string) => boolean | void | Promise<boolean | void> }) {
  const [pin, setPinValue] = useState("");
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);

  const press = async (d: string) => {
    if (busy) return;
    const next = (pin + d).slice(0, 4);
    setPinValue(next);
    if (next.length === 4) {
      setBusy(true);
      const ok = await onDone(next);
      setBusy(false);
      setPinValue("");
      if (ok === false) setShake((n) => n + 1);
    }
  };

  // A hardware or on-screen keyboard works too.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) void press(e.key);
      else if (e.key === "Backspace") setPinValue((p) => p.slice(0, -1));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  return (
    <div className="mt-4">
      <motion.div key={shake} animate={shake ? { x: [0, -10, 10, -8, 8, 0] } : {}} transition={{ duration: 0.35 }} className="flex justify-center gap-4" dir="ltr" aria-label={`أُدخل ${pin.length} من ٤`}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`h-5 w-5 rounded-full transition ${i < pin.length ? "bg-teal-600" : "bg-cream-200"}`} />
        ))}
      </motion.div>
      <div className="mx-auto mt-5 grid max-w-[18rem] grid-cols-3 gap-3" dir="ltr">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((k, i) =>
          k === "" ? (
            <span key={i} />
          ) : (
            <button
              key={i}
              type="button"
              disabled={busy}
              onClick={() => (k === "⌫" ? setPinValue((p) => p.slice(0, -1)) : void press(k))}
              aria-label={k === "⌫" ? "حذف" : k}
              className="h-16 rounded-2xl bg-cream-100 font-display text-2xl font-extrabold text-ink-900 transition active:scale-95 active:bg-teal-100"
            >
              {k === "⌫" ? "⌫" : toArabicDigits(k)}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

/** For phones without a screen lock: one adult question (a multiplication in words). */
function AdultQuestion({ onPass }: { onPass: () => void }) {
  const [q, setQ] = useState(() => gateQuestion());
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState("");
  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (lockRemaining() > 0) return setMsg("انتظر قليلًا ثم حاول.");
        if (answerGate(parseNumber(value) === q.answer)) return onPass();
        setMsg("إجابة غير صحيحة، جرّب السؤال الجديد.");
        setValue("");
        setQ(gateQuestion());
      }}
    >
      <p className="text-sm text-ink-500">هاتفك بلا قفل، فأجب عن هذا السؤال:</p>
      <div className="mt-2 font-display text-2xl font-extrabold text-teal-700">{q.text} = ؟</div>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        inputMode="numeric"
        autoComplete="off"
        maxLength={3}
        aria-label="الناتج"
        className="mt-3 h-14 w-full rounded-2xl bg-cream-100 text-center font-display text-2xl outline-none focus:ring-2 focus:ring-teal-300"
        dir="ltr"
      />
      {msg && <p className="mt-2 text-sm font-bold text-coral-500">{msg}</p>}
      <Button type="submit" size="lg" className="mt-3 w-full">
        تأكيد
      </Button>
    </form>
  );
}

/** In the parents' corner: change the PIN, and turn fingerprint/face/phone-lock entry on or off. */
export function PinSettings() {
  const [phone, setPhone] = useState<{ any: boolean; biometry: boolean } | null>(null);
  const [bio, setBioState] = useState(bioEnabled);
  const [step, setStep] = useState<"" | "new" | "confirm">("");
  const [first, setFirst] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => void phoneLockAvailable().then(setPhone), []);
  if (!hasPin()) return null;
  return (
    <Card className="mt-6 p-5">
      <div className="font-display text-lg font-extrabold">قفل ركن الوالدين</div>
      <div className="text-sm text-ink-500">رمزٌ من ٤ أرقام يحمي هذا الركن من الصغار.</div>
      {phone?.any && (
        <label className="mt-3 flex items-center gap-2 font-bold text-ink-700">
          <input
            type="checkbox"
            checked={bio}
            onChange={(e) => {
              setBio(e.target.checked);
              setBioState(e.target.checked);
            }}
            className="h-5 w-5 accent-teal-600"
          />
          {phone.biometry ? "الدخول بالبصمة أو الوجه" : "الدخول بقفل الهاتف"}
        </label>
      )}
      {step === "" ? (
        <Button tone="white" className="mt-3" onClick={() => (setMsg(""), setStep("new"))}>
          تغيير الرمز
        </Button>
      ) : (
        <div className="text-center">
          <p className="mt-3 text-ink-500">{step === "new" ? "اكتب الرمز الجديد" : "اكتبه مرة أخرى للتأكيد"}</p>
          <PinPad
            key={step}
            onDone={async (pin) => {
              if (step === "new") {
                setFirst(pin);
                setStep("confirm");
                return true;
              }
              if (pin !== first) {
                setMsg("الرمزان مختلفان، حاول مرة أخرى.");
                setStep("new");
                return false;
              }
              await setPin(pin, bio);
              setStep("");
              setMsg("تم تغيير الرمز ✓");
              return true;
            }}
          />
          <button onClick={() => setStep("")} className="mx-auto mt-3 block text-sm font-bold text-ink-500 underline">
            إلغاء
          </button>
        </div>
      )}
      {msg && <p className="mt-2 text-sm font-bold text-teal-700">{msg}</p>}
    </Card>
  );
}
