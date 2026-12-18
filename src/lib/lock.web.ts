import { useSyncExternalStore } from "react";

import { eraseLocalData } from "@/lib/db/open.web";
import { desktop } from "@/lib/desktop";
import Storage from "@/lib/kv";

/**
 * Version web : verrouillage d'AeroFolder par un code, et par Face ID / Touch ID si l'iPhone le permet
 * (clé d'accès « passkey » enregistrée sur ce téléphone, vérifiée par le système). C'est un écran de
 * verrouillage : il protège l'accès à l'app sur un téléphone déverrouillé ; les données, elles, sont
 * protégées par le chiffrement de l'iPhone.
 */

const KEY = "verrou";
/** Durée hors de l'app après laquelle elle se verrouille de nouveau. */
const RELOCK_AFTER = 60 * 1000;
/** Codes faux tolérés avant une attente, puis attente doublée à chaque nouvel échec (au plus 1 heure). */
const FREE_TRIES = 5;
const FIRST_PAUSE = 30 * 1000;
const MAX_PAUSE = 60 * 60 * 1000;
const TRIES_KEY = "verrou-essais";

type LockSettings = { salt: string; pinHash: string; credentialId?: string | null };

function readSettings(): LockSettings | null {
  try {
    const v = JSON.parse(Storage.getItemSync(KEY) ?? "null") as LockSettings | null;
    return v?.salt && v.pinHash ? v : null;
  } catch {
    return null;
  }
}

function saveSettings(s: LockSettings | null) {
  if (s) Storage.setItemSync(KEY, JSON.stringify(s));
  else Storage.removeItemSync(KEY);
  emit();
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Empreinte du code (PBKDF2-SHA-512, 150 000 tours) : le code lui-même n'est jamais enregistré. */
async function hashPin(pin: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-512", salt: fromB64(salt) as BufferSource, iterations: 150_000 }, key, 512);
  return b64(new Uint8Array(bits));
}

// ——— État verrouillé / déverrouillé ———

let locked = readSettings() !== null;
let hiddenAt: number | null = null;
// Essais enregistrés : recharger la page ne remet pas le compteur à zéro.
function readTries(): { failures: number; pausedUntil: number } {
  try {
    const v = JSON.parse(Storage.getItemSync(TRIES_KEY) ?? "null") as { failures?: number; pausedUntil?: number } | null;
    return { failures: Number(v?.failures) || 0, pausedUntil: Number(v?.pausedUntil) || 0 };
  } catch {
    return { failures: 0, pausedUntil: 0 };
  }
}
function saveTries(failures: number, pausedUntil: number) {
  if (failures === 0) Storage.removeItemSync(TRIES_KEY);
  else Storage.setItemSync(TRIES_KEY, JSON.stringify({ failures, pausedUntil }));
}
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") hiddenAt = Date.now();
    else if (hiddenAt !== null && Date.now() - hiddenAt > RELOCK_AFTER && readSettings()) {
      locked = true;
      emit();
    }
  });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

export function useLocked(): boolean {
  return useSyncExternalStore(subscribe, () => locked, () => false);
}

export type LockInfo = { enabled: boolean; faceId: boolean };

let info: LockInfo = { enabled: false, faceId: false };
function currentInfo(): LockInfo {
  const s = readSettings();
  const next = { enabled: s !== null, faceId: Boolean(s?.credentialId) };
  if (next.enabled !== info.enabled || next.faceId !== info.faceId) info = next;
  return info;
}

export function useLockInfo(): LockInfo {
  return useSyncExternalStore(subscribe, currentInfo, () => info);
}

function unlock() {
  locked = false;
  saveTries(0, 0);
  emit();
}

// ——— Code ———

export const PIN_LENGTH = { min: 4, max: 8 };

export function validPin(pin: string): boolean {
  return /^\d+$/.test(pin) && pin.length >= PIN_LENGTH.min && pin.length <= PIN_LENGTH.max;
}

/** Active le verrouillage (ou change le code). */
export async function setPin(pin: string): Promise<void> {
  if (!validPin(pin)) throw new Error("Code invalide.");
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  saveSettings({ salt, pinHash: await hashPin(pin, salt), credentialId: readSettings()?.credentialId ?? null });
}

export async function checkPin(pin: string): Promise<boolean> {
  const s = readSettings();
  if (!s) return true;
  return (await hashPin(pin, s.salt)) === s.pinHash;
}

/** Secondes d'attente avant un nouvel essai (après trop de codes faux), 0 sinon. */
export function waitSeconds(): number {
  return Math.max(0, Math.ceil((readTries().pausedUntil - Date.now()) / 1000));
}

/** Essai de déverrouillage par code. */
export async function unlockWithPin(pin: string): Promise<boolean> {
  if (waitSeconds() > 0) return false;
  if (await checkPin(pin)) {
    unlock();
    return true;
  }
  const failures = readTries().failures + 1;
  const over = failures - FREE_TRIES;
  saveTries(failures, over >= 0 ? Date.now() + Math.min(MAX_PAUSE, FIRST_PAUSE * 2 ** over) : 0);
  return false;
}

export function disableLock(): void {
  saveSettings(null);
  unlock();
}

/** Code oublié : efface AeroFolder de cet appareil, puis recharge l'app (le cloud n'est pas touché). */
export async function eraseThisDevice(): Promise<void> {
  await eraseLocalData();
  window.location.replace("/");
}

// ——— Face ID (clé d'accès sur ce téléphone) ———

/** Nom du déverrouillage biométrique de l'appareil. */
export function biometricName(): string {
  return desktop() ? "Windows Hello" : "Face ID";
}

export async function faceIdAvailable(): Promise<boolean> {
  try {
    return typeof PublicKeyCredential !== "undefined" && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

/** Enregistre Face ID pour déverrouiller (l'iPhone demande Face ID ou son code). */
export async function enableFaceId(): Promise<boolean> {
  const s = readSettings();
  if (!s) return false;
  const cred = (await navigator.credentials.create({
    publicKey: {
      rp: { name: "AeroFolder", id: window.location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "AeroFolder", displayName: "AeroFolder" },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) return false;
  saveSettings({ ...s, credentialId: b64(new Uint8Array(cred.rawId)) });
  return true;
}

export function disableFaceId(): void {
  const s = readSettings();
  if (s) saveSettings({ ...s, credentialId: null });
}

/**
 * Déverrouillage par Face ID ; à appeler depuis un appui de l'utilisateur.
 * Renvoie true si déverrouillé, sinon le nom de l'erreur du navigateur (ex. NotAllowedError).
 */
export async function unlockWithFaceId(): Promise<true | string> {
  const id = readSettings()?.credentialId;
  if (!id) return "NoCredential";
  try {
    const cred = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rpId: window.location.hostname,
        allowCredentials: [{ type: "public-key", id: fromB64(id) as BufferSource }],
        userVerification: "required",
        timeout: 60_000,
      },
    });
    if (!cred) return "NoCredential";
    unlock();
    return true;
  } catch (e) {
    // Annulé, refusé ou clé introuvable : le code reste possible.
    return e instanceof Error ? `${e.name}${e.message ? ` : ${e.message}` : ""}` : String(e);
  }
}
