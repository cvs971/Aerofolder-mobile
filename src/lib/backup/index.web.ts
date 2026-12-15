import { Asset } from "expo-asset";
import Constants from "expo-constants";
import * as DocumentPicker from "expo-document-picker";

import { shareOrDownload } from "@/components/web-dialogs";
import { read, write } from "@/lib/db";
import type { Snapshot } from "@/lib/db/repo";
import { SCHEMA_VERSION } from "@/lib/db/schema";
import { fetchBytes, readStoredBytes, writeStoredBytes } from "@/lib/files/store.web";
import Storage from "@/lib/kv";
import { fullName, readProfile } from "@/lib/profile";
import type { Format } from "@/lib/i18n/format";
import { mark, type TFunction } from "@/lib/i18n/translate";
import { idbDelete } from "@/lib/web/idb";

import { BackupError, backupFileName, buildBackup, MAX_BACKUP_BYTES, parseBackup, type BackupLabels, type ParsedBackup } from "./archive";
import { buildSummary } from "./summary";
import { renderSummaryPdf } from "./summary-pdf";

/**
 * Version web : même fichier ZIP que sur le téléphone (il se restaure dans les deux sens).
 * Il est proposé au menu de partage de l'iPhone : « Enregistrer dans Fichiers » → iCloud Drive.
 */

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
    const uri = asset?.localUri ?? asset?.uri;
    return uri ? await fetchBytes(uri) : null;
  } catch {
    return null;
  }
}

/** Fichier de sauvegarde prêt à être partagé. */
export type BackupFile = { bytes: Uint8Array; name: string };
export type BackupResult = { file: BackupFile; fileCount: number; missing: string[]; missingInCloud: string[] };

export async function summaryPdfBytes(snapshot: Snapshot, labels: BackupLabels, t: TFunction, fmt: Format, now: string): Promise<Uint8Array> {
  return renderSummaryPdf(
    { owner: fullName(readProfile()) || t("Dossier du technicien"), generatedOn: fmt.date(now.slice(0, 10)) ?? now, sections: buildSummary(snapshot, labels, t, fmt), logoPng: await logoBytes() },
    t,
  );
}

/** Construit le ZIP en mémoire. Rien n'est envoyé nulle part à cette étape. */
export async function createBackupFile(t: TFunction, fmt: Format, _readFile?: unknown): Promise<BackupResult> {
  const snapshot = read((r) => r.exportSnapshot());
  const contents = new Map<string, Uint8Array | null>();
  for (const f of snapshot.files) contents.set(f.stored_name, await readStoredBytes(f.stored_name));
  const labels = backupLabels(t);
  const now = new Date().toISOString();
  const summaryPdf = await summaryPdfBytes(snapshot, labels, t, fmt, now);
  const { zip, missing, fileCount } = buildBackup({
    snapshot,
    readFile: (name) => contents.get(name) ?? null,
    summaryPdf,
    labels,
    schemaVersion: SCHEMA_VERSION,
    appVersion: Constants.expoConfig?.version ?? "?",
    now,
  });
  return { file: { bytes: zip, name: backupFileName(now) }, fileCount, missing: missing.map((m) => m.name), missingInCloud: [] };
}

/** Menu de partage de l'iPhone sur le ZIP (ou téléchargement sur ordinateur). */
export async function shareBackup(file: BackupFile, _t: TFunction): Promise<void> {
  await shareOrDownload(file.bytes, file.name, "application/zip");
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

/** Choix d'un ZIP (iCloud Drive, Fichiers…) puis vérification complète. */
export async function pickBackup(): Promise<ParsedBackup | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ["application/zip", "application/x-zip-compressed", "application/octet-stream", ".zip"] });
  if (r.canceled) return null;
  const asset = r.assets[0]!;
  if ((asset.size ?? 0) > MAX_BACKUP_BYTES) throw new BackupError(mark("Sauvegarde trop volumineuse pour être restaurée sur ce téléphone."));
  return parseBackup(await fetchBytes(asset.uri), SCHEMA_VERSION);
}

/**
 * Remplace le dossier actuel par la sauvegarde vérifiée, dans le même ordre prudent que sur le téléphone :
 * 1) écrire les fichiers ; 2) remplacer la base ; 3) seulement alors, effacer les anciens fichiers.
 */
export async function restoreBackup(backup: ParsedBackup): Promise<void> {
  const before = new Set(read((r) => r.allFiles()).map((f) => f.stored_name));
  const written: string[] = [];
  try {
    for (const [name, bytes] of backup.files) {
      if (!before.has(name)) {
        await writeStoredBytes(name, bytes);
        written.push(name);
      }
    }
    write((r) => r.importSnapshot(backup.snapshot));
  } catch (e) {
    for (const name of written) await idbDelete("files", name).catch(() => undefined);
    throw e;
  }
  const keep = new Set(backup.files.keys());
  for (const name of before) if (!keep.has(name)) await idbDelete("files", name).catch(() => undefined);
}
