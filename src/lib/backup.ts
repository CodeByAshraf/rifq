/**
 * Keeps a copy of everything RIFQ stores in localStorage (keys "rifq.*": progress, Mushaf
 * position, Fajr alarm, settings) in the app's native storage (Android SharedPreferences, iOS
 * UserDefaults). The WebView's localStorage can be cleared by the system when the phone is low
 * on space; the native copy is not. At start-up any missing key is restored from the copy.
 * Never leaves the device. App only (a browser has no native storage).
 */
import { isNative } from "@/lib/native";

const BACKUP_KEY = "rifq.backup.v1";
const PREFIX = "rifq.";

function snapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) out[k] = localStorage.getItem(k) ?? "";
    }
  } catch {
    /* storage unavailable */
  }
  return out;
}

/** Before the app renders: put back any key the system removed. */
export async function restoreBackup(): Promise<void> {
  if (!isNative()) return;
  try {
    const { Preferences } = await import("@capacitor/preferences");
    const { value } = await Preferences.get({ key: BACKUP_KEY });
    if (!value) return;
    const saved = JSON.parse(value) as unknown;
    if (!saved || typeof saved !== "object") return;
    for (const [k, v] of Object.entries(saved as Record<string, unknown>)) {
      // Only our own keys, only strings; the stores validate the contents when they load them.
      if (k.startsWith(PREFIX) && typeof v === "string" && localStorage.getItem(k) === null) localStorage.setItem(k, v);
    }
  } catch {
    /* no copy, or unreadable: start as usual */
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;

/** Saves the copy now. */
export async function backupNow(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!isNative()) return;
  try {
    const { Preferences } = await import("@capacitor/preferences");
    await Preferences.set({ key: BACKUP_KEY, value: JSON.stringify(snapshot()) });
  } catch {
    /* best effort */
  }
}

/** Saves the copy a moment after the last change (many quick changes, one write). */
export function scheduleBackup(): void {
  if (!isNative()) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void backupNow(), 3000);
}

/** «Delete all data on this device»: the copy goes too. */
export async function clearBackup(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!isNative()) return;
  try {
    const { Preferences } = await import("@capacitor/preferences");
    await Preferences.remove({ key: BACKUP_KEY });
  } catch {
    /* nothing to remove */
  }
}
