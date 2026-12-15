/**
 * Verrouillage par code / Face ID : version web seulement (voir lock.web.ts).
 * Sur le téléphone, l'app iPhone/Android n'a pas d'écran de verrouillage pour l'instant.
 */
export type LockInfo = { enabled: boolean; faceId: boolean };

export function useLocked(): boolean {
  return false;
}

export function biometricName(): string {
  return "Face ID";
}

export function useLockInfo(): LockInfo {
  return { enabled: false, faceId: false };
}
