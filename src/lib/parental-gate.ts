/**
 * Parental gate: parents-only screens (account, family, settings, alarm setup, sharing) open
 * only for an adult. App-store kids rules require such a gate before settings, external actions
 * and account screens.
 * - The parent sets a 4-digit PIN (stored only as a salted PBKDF2 hash) and may also unlock with
 *   the phone's own lock: fingerprint, face or the phone's PIN (src/lib/biometric.ts).
 * - Setting the PIN the first time, and «نسيت الرمز», need the phone's lock, or, on a phone
 *   without one, the adult question below (a multiplication written in words).
 * - Wrong PINs lock the keypad for a while. The unlock lives in memory for a few minutes.
 */
const UNLOCK_MS = 5 * 60_000;
let unlockedAt = -Infinity;

/** Routes behind the gate. */
export const PARENT_ROUTES = new Set(["/parents", "/family", "/login", "/app", "/fajr", "/adults-fajr", "/motivate", "/placement"]);

export const isUnlocked = (now = Date.now()) => now - unlockedAt < UNLOCK_MS;
export const unlock = (now = Date.now()) => {
  unlockedAt = now;
};

// ---------------------------------------------------------------- PIN

const PIN_KEY = "rifq.gate.v1";
const ITER = 120_000;
interface PinRecord {
  salt: string;
  hash: string;
  bio: boolean;
}

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function readPin(): PinRecord | null {
  try {
    const v = JSON.parse(localStorage.getItem(PIN_KEY) ?? "null");
    if (v && typeof v.salt === "string" && typeof v.hash === "string") return { salt: v.salt, hash: v.hash, bio: v.bio === true };
  } catch {
    /* unreadable: treated as no PIN */
  }
  return null;
}

async function derive(pin: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITER }, key, 256);
  return b64(bits);
}

/** @public */
export const isPin = (pin: string) => /^\d{4}$/.test(pin);
export const hasPin = () => readPin() !== null;
export const bioEnabled = () => readPin()?.bio === true;

export async function setPin(pin: string, bio: boolean): Promise<void> {
  if (!isPin(pin)) throw new Error("PIN must be 4 digits");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const rec: PinRecord = { salt: b64(salt), hash: await derive(pin, salt), bio };
  localStorage.setItem(PIN_KEY, JSON.stringify(rec));
}

export function setBio(bio: boolean) {
  const r = readPin();
  if (r) localStorage.setItem(PIN_KEY, JSON.stringify({ ...r, bio }));
}

/** Checks a PIN (with the same lockout as the question). Unlocks on success. */
export async function checkPin(pin: string, now = Date.now()): Promise<boolean> {
  if (lockRemaining(now) > 0) return false;
  const r = readPin();
  if (!r || !isPin(pin)) return answerGate(false, now);
  const ok = (await derive(pin, unb64(r.salt))) === r.hash;
  return answerGate(ok, now);
}

const ONES = ["", "واحد", "اثنين", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة"];
const TEENS: Record<number, string> = {
  12: "اثنا عشر",
  13: "ثلاثة عشر",
  14: "أربعة عشر",
  15: "خمسة عشر",
  16: "ستة عشر",
  17: "سبعة عشر",
  18: "ثمانية عشر",
  19: "تسعة عشر",
};

/**
 * A question like «سبعة عشر × ستة» (12..19 × 3..9, answer 36..171) with its answer. Written in
 * words, two-digit by one-digit: beyond young readers, easy for an adult.
 */
export function gateQuestion(r: () => number = Math.random): { text: string; answer: number } {
  const a = 12 + Math.floor(r() * 8);
  const b = 3 + Math.floor(r() * 7);
  return { text: `${TEENS[a]} × ${ONES[b]}`, answer: a * b };
}

/** After MAX_FAILS wrong answers in a row, the gate refuses answers for LOCK_MS (stops guessing). */
const MAX_FAILS = 5;
const LOCK_MS = 60_000;
let fails = 0;
let lockedAt = -Infinity;

/** Milliseconds left before another answer is accepted (0 = open). */
export const lockRemaining = (now = Date.now()) => Math.max(0, lockedAt + LOCK_MS - now);

/** Records an answer; returns true if it passed. */
export function answerGate(ok: boolean, now = Date.now()): boolean {
  if (lockRemaining(now) > 0) return false;
  if (ok) {
    fails = 0;
    unlock(now);
    return true;
  }
  if (++fails >= MAX_FAILS) {
    fails = 0;
    lockedAt = now;
  }
  return false;
}
