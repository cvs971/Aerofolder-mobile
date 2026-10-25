import { Asset } from "expo-asset";
import Constants from "expo-constants";
import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import Storage from "expo-sqlite/kv-store";

import { read, write } from "@/lib/db";
import type { Snapshot } from "@/lib/db/repo";
import { SCHEMA_VERSION } from "@/lib/db/schema";
import { storedFile } from "@/lib/files/store";
import { fullName, readProfile } from "@/lib/profile";
import type { Format } from "@/lib/i18n/format";
import { mark, type TFunction } from "@/lib/i18n/translate";

import { BackupError, backupFileName, buildBackup, MAX_BACKUP_BYTES, parseBackup, type BackupLabels, type ParsedBackup } from "./archive";
import { buildSummary } from "./summary";
import { renderSummaryPdf } from "./summary-pdf";

const LAST_BACKUP_KEY = "derniere_sauvegarde";

export function backupLabels(t: TFunction): BackupLabels {
  return {
    summaryName: `AeroFolder - ${t("Récapitulatif du dossier")}.pdf`,
    rubric: {
      licences: t("Licence"),
      aprs_cards: t("Carte APRS"),
      qualifications: t("Qualifications"),
      certificates: t("Formations"),
      materials: t("Expérience"),
      experience_records: t("Expérience"),
      other_documents: t("Autres documents"),
    },
  };
}

async function logoBytes(): Promise<Uint8Array | null> {
  try {
    const [asset] = await Asset.loadAsync(require("@/assets/images/logo-blanc.png"));
    return asset?.localUri ? new File(asset.localUri).bytesSync() : null;
  } catch {
    return null; // le récapitulatif garde alors le nom « AeroFolder » en texte
  }
}

function exportFolder(): Directory {
  const dir = new Directory(Paths.cache, "sauvegardes");
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true });
  return dir;
}

/** `missingInCloud` : archives restées dans le cloud, illisibles au moment de la sauvegarde. */
export type BackupResult = { file: File; fileCount: number; missing: string[]; missingInCloud: string[] };

/** Récapitulatif PDF du dossier, le même dans la sauvegarde ZIP et dans le dossier cloud. */
export async function summaryPdfBytes(snapshot: Snapshot, labels: BackupLabels, t: TFunction, fmt: Format, now: string): Promise<Uint8Array> {
  return renderSummaryPdf(
    { owner: fullName(readProfile()) || t("Dossier du technicien"), generatedOn: fmt.date(now.slice(0, 10)) ?? now, sections: buildSummary(snapshot, labels, t, fmt), logoPng: await logoBytes() },
    t,
  );
}

/** Construit le ZIP de sauvegarde dans le cache de l'app. Rien n'est envoyé nulle part à cette étape. */
export async function createBackupFile(
  t: TFunction,
  fmt: Format,
  readFile: (f: Snapshot["files"][number]) => Uint8Array | null = (f) => {
    const local = storedFile(f.stored_name);
    return local.exists ? local.bytesSync() : null;
  },
): Promise<BackupResult> {
  const snapshot = read((r) => r.exportSnapshot());
  const labels = backupLabels(t);
  const now = new Date().toISOString();
  const summaryPdf = await summaryPdfBytes(snapshot, labels, t, fmt, now);
  const { zip, missing, fileCount } = buildBackup({
    snapshot,
    readFile: (name) => {
      const f = snapshot.files.find((x) => x.stored_name === name);
      return f ? readFile(f) : null;
    },
    summaryPdf,
    labels,
    schemaVersion: SCHEMA_VERSION,
    appVersion: Constants.expoConfig?.version ?? "?",
    now,
  });
  const file = new File(exportFolder(), backupFileName(now));
  file.create();
  file.write(zip);
  return { file, fileCount, missing: missing.filter((m) => !m.cloud_path).map((m) => m.name), missingInCloud: missing.filter((m) => m.cloud_path).map((m) => m.name) };
}

/**
 * Ouvre le menu de partage du téléphone sur le ZIP : « Enregistrer dans Fichiers » (iCloud Drive,
 * Google Drive, OneDrive…), AirDrop, e-mail. L'app ne peut pas savoir où le fichier a été enregistré :
 * elle retient seulement la date à laquelle la sauvegarde a été proposée.
 */
export async function shareBackup(file: File, t: TFunction): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new BackupError(mark("Le partage de fichiers n'est pas disponible sur cet appareil."));
  await Sharing.shareAsync(file.uri, { mimeType: "application/zip", UTI: "public.zip-archive", dialogTitle: t("Enregistrer la sauvegarde") });
  try {
    Storage.setItemSync(LAST_BACKUP_KEY, new Date().toISOString());
  } catch {
    // Date indicative seulement.
  }
}

export function lastBackupAt(): string | null {
  try {
    return Storage.getItemSync(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

/** Choix d'un ZIP (sur le téléphone, iCloud Drive, Google Drive, OneDrive…) puis vérification complète. */
export async function pickBackup(): Promise<ParsedBackup | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ["application/zip", "application/x-zip-compressed", "application/octet-stream"], copyToCacheDirectory: true });
  if (r.canceled) return null;
  const asset = r.assets[0]!;
  const file = new File(asset.uri);
  if ((asset.size ?? file.size ?? 0) > MAX_BACKUP_BYTES) throw new BackupError(mark("Sauvegarde trop volumineuse pour être restaurée sur ce téléphone."));
  try {
    return parseBackup(file.bytesSync(), SCHEMA_VERSION);
  } finally {
    if (file.exists) file.delete();
  }
}

/**
 * Remplace le dossier actuel par la sauvegarde vérifiée.
 * Ordre choisi pour ne jamais perdre de données : 1) écrire les fichiers restaurés ; 2) remplacer la base
 * en une transaction ; 3) seulement alors, effacer les anciens fichiers devenus inutiles.
 * Si l'étape 2 échoue, les fichiers ajoutés à l'étape 1 sont retirés et l'ancien dossier reste intact.
 */
export function restoreBackup(backup: ParsedBackup): void {
  const before = new Set(read((r) => r.allFiles()).map((f) => f.stored_name));
  const written: string[] = [];
  try {
    for (const [name, bytes] of backup.files) {
      const f = storedFile(name);
      if (!f.exists) {
        f.create();
        f.write(bytes);
        written.push(name);
      }
    }
    write((r) => r.importSnapshot(backup.snapshot));
  } catch (e) {
    for (const name of written) {
      const f = storedFile(name);
      if (f.exists && !before.has(name)) f.delete();
    }
    throw e;
  }
  const keep = new Set(backup.files.keys());
  for (const name of before) {
    if (!keep.has(name)) {
      const f = storedFile(name);
      if (f.exists) f.delete();
    }
  }
}
