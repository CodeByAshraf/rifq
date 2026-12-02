/**
 * The phone's own lock for the parental gate: fingerprint, face, or the phone's PIN / pattern.
 * App only; in a browser it reports "not available".
 */
import { isNative } from "@/lib/native";

/** Can the phone confirm its owner (biometrics or a screen lock)? */
export async function phoneLockAvailable(): Promise<{ any: boolean; biometry: boolean }> {
  if (!isNative()) return { any: false, biometry: false };
  try {
    const { BiometricAuth } = await import("@aparajita/capacitor-biometric-auth");
    const r = await BiometricAuth.checkBiometry();
    return { any: r.isAvailable || r.deviceIsSecure, biometry: r.isAvailable };
  } catch {
    return { any: false, biometry: false };
  }
}

/** Asks the phone to confirm its owner. Resolves true only on success. */
export async function confirmWithPhoneLock(reason: string): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const { BiometricAuth } = await import("@aparajita/capacitor-biometric-auth");
    await BiometricAuth.authenticate({
      reason,
      cancelTitle: "إلغاء",
      allowDeviceCredential: true,
      iosFallbackTitle: "استخدم رمز الهاتف",
      androidTitle: "ركن الوالدين",
      androidSubtitle: reason,
      androidConfirmationRequired: false,
    });
    return true;
  } catch {
    return false;
  }
}
