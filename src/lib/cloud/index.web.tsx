import { useEffect, useState } from "react";
import { Alert } from "react-native";

import { showFile } from "@/components/web-dialogs";
import { BackupError, MAX_BACKUP_BYTES, parseBackup, type ParsedBackup } from "@/lib/backup/archive";
import { backupLabels, createBackupFile, restoreBackup, summaryPdfBytes } from "@/lib/backup/index.web";
import { safeFileName } from "@/lib/backup/format";
import { read, useDataVersion } from "@/lib/db";
import { SCHEMA_VERSION } from "@/lib/db/schema";
import type { StoredFile } from "@/lib/dossier/model";
import { detectMime, readStoredBytes } from "@/lib/files/store.web";
import type { Format } from "@/lib/i18n/format";
import { useLocale } from "@/lib/i18n/locale";
import { mark, type TFunction } from "@/lib/i18n/translate";
import Storage from "@/lib/kv";

import { driveFor } from "./drives.web";
import { accessToken, AuthError, finishLogin, forgetTokens, PROVIDER_NAMES, providerAvailable, renewSilently, startLogin, type ProviderId } from "./oauth.web";
import { CLOUD_ROOT, cloudPlan, filesToCopy, signature, type CopiedState } from "./plan";
import { forgetSyncBase, hasSyncedData, SyncError, SyncRetry, syncData } from "./sync.web";

/**
 * Version web (et programme Windows) : le dossier est synchronisé entre appareils par Google Drive ou
 * OneDrive (sync.web.ts), puis recopié lisiblement (AeroFolder/Licence/…, récapitulatif PDF) et
 * sauvegardé en entier (ZIP). Les copies lisibles ne sont jamais effacées du cloud.
 */

export { PROVIDER_NAMES, providerAvailable, type ProviderId };

const SETTINGS_KEY = "cloud-web";

/**
 * `uri` : le service choisi (google / onedrive), pour garder la même forme que sur le téléphone.
 * `lastBackup` / `backupHash` : dernière sauvegarde complète (ZIP) déposée dans le cloud, et empreinte du dossier à ce moment.
 */
type CloudSettings = {
  uri: ProviderId;
  name: string;
  lastSync: string | null;
  /** Dernière synchronisation réussie du dossier avec les autres appareils. */
  lastData?: string | null;
  copied: CopiedState;
  lastBackup?: string | null;
  backupHash?: string | null;
  /** Empreinte du dossier lors de la dernière copie lisible : rien à recopier s'il n'a pas changé. */
  copiedHash?: string | null;
};
export type CloudStatus = { settings: CloudSettings | null; running: boolean; error: string | null; progress: string | null };

export class CloudError extends Error {}

const RECONNECT = mark("Reconnectez votre cloud pour reprendre la copie.");

function readSettings(): CloudSettings | null {
  try {
    const v = JSON.parse(Storage.getItemSync(SETTINGS_KEY) ?? "null") as Partial<CloudSettings> | null;
    return v && (v.uri === "google" || v.uri === "onedrive")
      ? { uri: v.uri, name: PROVIDER_NAMES[v.uri], lastSync: v.lastSync ?? null, copied: v.copied ?? {}, lastBackup: v.lastBackup ?? null, backupHash: v.backupHash ?? null, copiedHash: v.copiedHash ?? null, lastData: v.lastData ?? null }
      : null;
  } catch {
    return null;
  }
}

function saveSettings(s: CloudSettings | null) {
  if (s) Storage.setItemSync(SETTINGS_KEY, JSON.stringify(s));
  else Storage.removeItemSync(SETTINGS_KEY);
}

let status: CloudStatus = { settings: readSettings(), running: false, error: null, progress: null };
const listeners = new Set<() => void>();

function setStatus(patch: Partial<CloudStatus>) {
  status = { ...status, ...patch };
  if ("settings" in patch) saveSettings(status.settings);
  for (const l of listeners) l();
}

/**
 * À l'ouverture, avant le premier affichage : si le jeton Google a expiré, part le renouveler tout de suite
 * (aller-retour discret chez Google) et renvoie true. L'app ne s'affiche alors qu'au retour : pas d'accueil
 * qui apparaît puis disparaît, ni d'écran de verrouillage interrompu.
 */
export function renewCloudAtStartup(): boolean {
  const provider = status.settings?.uri;
  return provider ? providerAvailable(provider) && renewSilently(provider) : false;
}

export function useCloudStatus(): CloudStatus {
  const [s, setS] = useState(status);
  useEffect(() => {
    const l = () => setS(status);
    listeners.add(l);
    l();
    return () => void listeners.delete(l);
  }, []);
  return s;
}

/** Chemin dans le cloud : sous « AeroFolder/ » dans Google Drive ; OneDrive range déjà l'app dans Applications/AeroFolder. */
const inRoot = (provider: ProviderId, p: string) => (provider === "google" ? `${CLOUD_ROOT}/${p}` : p);

/** Sauvegarde complète (le même ZIP que « Créer une sauvegarde »), remplacée à chaque nouvelle sauvegarde. */
const BACKUP_NAME = "AeroFolder - sauvegarde complète.zip";

/** Une sauvegarde complète au plus tous les quarts d'heure : les documents, eux, sont copiés aussitôt. */
const BACKUP_INTERVAL = 15 * 60 * 1000;

/** Empreinte du dossier (fiches et fichiers) : une sauvegarde n'est refaite que si quelque chose a changé. */
function dossierHash(): string {
  const text = JSON.stringify(read((r) => r.exportSnapshot()));
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${text.length}:${(h >>> 0).toString(16)}`;
}

let backupTimer: ReturnType<typeof setTimeout> | null = null;

/** Dépose la sauvegarde complète dans le cloud. `force` : même si rien n'a changé ou si la dernière est récente. */
async function backupIfNeeded(drive: ReturnType<typeof driveFor>, provider: ProviderId, t: TFunction, fmt: Format, force: boolean): Promise<void> {
  const s = status.settings;
  if (!s) return;
  // Un dossier vide n'est jamais sauvegardé : il effacerait une sauvegarde utile.
  // (Le dossier vient d'être synchronisé : il contient aussi ce que les autres appareils ont déposé.)
  if (read((r) => r.isEmpty())) return;
  const hash = dossierHash();
  if (!force && s.backupHash === hash) return;
  const elapsed = s.lastBackup ? Date.now() - Date.parse(s.lastBackup) : Infinity;
  if (!force && elapsed < BACKUP_INTERVAL) {
    // Trop tôt : la sauvegarde sera faite à la fin du délai.
    if (!backupTimer) backupTimer = setTimeout(() => {
      backupTimer = null;
      void syncCloud(t, fmt);
    }, BACKUP_INTERVAL - elapsed);
    return;
  }
  setStatus({ progress: t("Sauvegarde complète dans le cloud…") });
  const { file } = await createBackupFile(t, fmt);
  await drive.upload(inRoot(provider, BACKUP_NAME), file.bytes, "application/zip");
  if (status.settings?.uri === provider) setStatus({ settings: { ...status.settings, lastBackup: new Date().toISOString(), backupHash: hash } });
}

/** Copie lisible du dossier (rubriques, documents, récapitulatif PDF), seulement s'il a changé. */
async function copyReadable(drive: ReturnType<typeof driveFor>, provider: ProviderId, t: TFunction, fmt: Format, force: boolean): Promise<void> {
  const copiedBefore = status.settings?.copied ?? {};
  const snapshot = read((r) => r.exportSnapshot());
  const labels = backupLabels(t);
  const copyHash = `${JSON.stringify(labels)}|${dossierHash()}`;
  if (!force && status.settings?.copiedHash === copyHash) return;
  const plan = cloudPlan(snapshot, labels);
  for (const folder of plan.folders) await drive.ensureFolder(inRoot(provider, folder));

  const copied: CopiedState = {};
  for (const f of plan.files) if (copiedBefore[f.path] === signature(f)) copied[f.path] = copiedBefore[f.path]!;
  const todo = filesToCopy(plan, copiedBefore, () => true);
  for (const [i, f] of todo.entries()) {
    setStatus({ progress: t("Copie de {n} sur {total}…", { n: i + 1, total: todo.length }) });
    const bytes = await readStoredBytes(f.storedName);
    if (!bytes) continue; // fichier absent de ce téléphone : rien à copier, rien d'inventé
    await drive.upload(inRoot(provider, f.path), bytes, f.mime);
    copied[f.path] = signature(f);
    // Progrès enregistré au fur et à mesure : une copie interrompue reprend où elle s'était arrêtée.
    if (status.settings?.uri === provider) setStatus({ settings: { ...status.settings, copied: { ...status.settings.copied, ...copied } } });
  }

  const now = new Date().toISOString();
  await drive.upload(inRoot(provider, safeFileName(labels.summaryName, "recapitulatif.pdf")), await summaryPdfBytes(snapshot, labels, t, fmt, now), "application/pdf");
  if (status.settings?.uri === provider) setStatus({ settings: { ...status.settings, copied, lastSync: now, copiedHash: copyHash } });
}

let again = false;

/** Met le cloud à jour. Un appel pendant une copie en cours relance une copie juste après. */
export async function syncCloud(t: TFunction, fmt: Format, o: { forceBackup?: boolean } = {}): Promise<void> {
  const settings = status.settings;
  if (!settings) return;
  if (status.running) {
    again = true;
    return;
  }
  setStatus({ running: true, error: null, progress: null });
  const provider = settings.uri;
  try {
    const drive = driveFor(provider, await accessToken(provider));
    await syncData(drive, provider, (p) => inRoot(provider, p), (n, total) => setStatus({ progress: t("Réception de {n} document(s) sur {total}…", { n, total }) }));
    if (status.settings?.uri === provider) setStatus({ settings: { ...status.settings, lastData: new Date().toISOString() } });
    await copyReadable(drive, provider, t, fmt, o.forceBackup === true);
    await backupIfNeeded(drive, provider, t, fmt, o.forceBackup === true);
  } catch (e) {
    if (e instanceof SyncRetry) again = true;
    else
      setStatus({
        error:
          e instanceof AuthError
            ? RECONNECT
            : e instanceof SyncError
              ? e.message
              : mark("La synchronisation avec le cloud a échoué. Vérifiez la connexion Internet, puis réessayez."),
      });
  } finally {
    setStatus({ running: false, progress: null });
  }
  if (again) {
    again = false;
    await syncCloud(t, fmt);
  }
}

/** Sauvegarde complète tout de suite (bouton « Sauvegarder maintenant »). */
export function backupToCloud(t: TFunction, fmt: Format): Promise<void> {
  return syncCloud(t, fmt, { forceBackup: true });
}

/** Après une restauration depuis le cloud : la sauvegarde du cloud correspond à ce dossier. */
export function markRestoredFromCloud(): void {
  if (status.settings) setStatus({ settings: { ...status.settings, lastBackup: new Date().toISOString(), backupHash: dossierHash() } });
}

/** Le cloud connecté contient-il un dossier synchronisé (d'un autre appareil) ? */
export async function cloudHasSyncedDossier(): Promise<boolean> {
  const s = status.settings;
  if (!s) return false;
  return hasSyncedData(driveFor(s.uri, await accessToken(s.uri)), (p) => inRoot(s.uri, p));
}

/** Restaure la sauvegarde complète du cloud sur ce téléphone. */
export async function restoreCloudBackup(backup: ParsedBackup): Promise<void> {
  await restoreBackup(backup);
  markRestoredFromCloud();
}

/** Récupère et vérifie la sauvegarde complète du cloud ; null s'il n'y en a pas encore. */
export async function fetchCloudBackup(): Promise<ParsedBackup | null> {
  const s = status.settings;
  if (!s) return null;
  try {
    const drive = driveFor(s.uri, await accessToken(s.uri));
    const bytes = await drive.download(inRoot(s.uri, BACKUP_NAME));
    if (!bytes) return null;
    if (bytes.byteLength > MAX_BACKUP_BYTES) throw new BackupError(mark("Sauvegarde trop volumineuse pour être restaurée sur ce téléphone."));
    return parseBackup(bytes, SCHEMA_VERSION);
  } catch (e) {
    if (e instanceof AuthError) {
      setStatus({ error: RECONNECT });
      throw new CloudError(RECONNECT);
    }
    throw e;
  }
}

/** Connexion (ou reconnexion) à Google Drive ou OneDrive : la page part chez le service, puis revient. */
export async function connectCloud(provider: ProviderId): Promise<void> {
  await startLogin(provider);
}

/** Retour de connexion sur /connexion-cloud : enregistre le service choisi. */
export async function finishCloudLogin(): Promise<{ provider: ProviderId; returnTo: string | null } | null> {
  const done = await finishLogin();
  if (!done) return null;
  const { provider } = done;
  const previous = status.settings;
  const same = previous?.uri === provider;
  if (same) setStatus({ settings: { ...previous }, error: null });
  else {
    await forgetSyncBase();
    setStatus({ settings: { uri: provider, name: PROVIDER_NAMES[provider], lastSync: null, copied: {} }, error: null });
  }
  return { provider, returnTo: done.returnTo };
}

/** Le jeton a expiré : signale qu'il faut se reconnecter (après un renouvellement discret refusé). */
export function markReconnectNeeded(): void {
  if (status.settings) setStatus({ error: RECONNECT });
}

export function cloudDeleteNote(t: TFunction): string {
  return status.settings ? ` ${t("Les copies déjà faites dans votre dossier cloud y restent.")}` : "";
}

export function purgeTemporaryFiles(): void {}

/** Lecture synchrone impossible dans le navigateur : la sauvegarde web lit les fichiers elle-même. */
export function readFileBytes(_f: Pick<StoredFile, "stored_name" | "cloud_path">): Uint8Array | null {
  return null;
}

/** Ouvre un fichier du dossier dans la visionneuse de la page. */
export async function openStoredFile(f: StoredFile, t: TFunction): Promise<void> {
  const bytes = await readStoredBytes(f.stored_name);
  if (!bytes) {
    Alert.alert(t("Fichier introuvable"), t("Il a peut-être été supprimé de ce téléphone."));
    return;
  }
  showFile(bytes, f.name, detectMime(f.mime, f.name) ?? "application/octet-stream");
}

export async function chooseCloudFolder(_t: TFunction, _fmt: Format): Promise<boolean> {
  throw new CloudError("Indisponible dans la version web.");
}

/** Arrête la copie. Ce qui est déjà dans le cloud y reste. */
export function disconnectCloud(_t: TFunction): void {
  forgetTokens();
  void forgetSyncBase();
  setStatus({ settings: null, error: null });
}

/** Délai entre deux synchronisations quand l'app reste ouverte, pour recevoir les changements des autres appareils. */
const POLL_INTERVAL = 2 * 60 * 1000;

/**
 * Synchronisation automatique : à l'ouverture, quelques secondes après chaque modification du dossier,
 * au retour dans l'app et toutes les 2 minutes quand elle est à l'écran.
 */
export function CloudSync() {
  const { t, fmt, locale } = useLocale();
  const version = useDataVersion();
  const { settings } = useCloudStatus();
  const provider = settings?.uri ?? null;

  useEffect(() => {
    if (!provider || !providerAvailable(provider)) return;
    // Le jeton expiré à l'ouverture est renouvelé avant l'affichage (renewCloudAtStartup).
    const timer = setTimeout(() => void syncCloud(t, fmt), 3000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, provider, locale]);

  useEffect(() => {
    if (!provider || !providerAvailable(provider)) return;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      // Retour dans l'app après plus d'une heure : jeton renouvelé tout de suite, avant toute action.
      if (renewSilently(provider)) return;
      void syncCloud(t, fmt);
    };
    const timer = setInterval(tick, POLL_INTERVAL);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [provider, t, fmt]);

  return null;
}
