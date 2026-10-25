import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";

import { write } from "@/lib/db";
import { FILE_TYPES, MAX_FILE_BYTES, MAX_FILES_PER_RECORD, type FileMime, type ParentType } from "@/lib/dossier/constants";
import type { StoredFile } from "@/lib/dossier/model";
import { mark } from "@/lib/i18n/translate";

/**
 * Fichiers du dossier : copiés dans l'espace privé de l'app (sauvegardé par la sauvegarde du téléphone,
 * jamais visible des autres apps). La base ne garde que le nom interne, pas le chemin absolu,
 * qui change d'une installation à l'autre.
 */
const FOLDER = "fichiers";

function folder(): Directory {
  const dir = new Directory(Paths.document, FOLDER);
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

export function storedFile(storedName: string): File {
  return new File(folder(), storedName);
}

const EXTENSIONS: Record<FileMime, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic" };

/** Type réel à partir du type annoncé ou, à défaut, de l'extension. */
export function detectMime(declared: string | null | undefined, name: string): FileMime | null {
  const d = declared?.toLowerCase();
  if (d && d in FILE_TYPES) return d as FileMime;
  if (d === "image/jpg") return "image/jpeg";
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "heic" || ext === "heif") return "image/heic";
  return null;
}

export type Picked = { uri: string; name: string | null; mime: string | null; size: number | null };

export class FileError extends Error {}

/**
 * Copie un fichier choisi dans le dossier de l'app et l'enregistre sur la fiche.
 * Rien n'est annoncé comme enregistré tant que la copie et l'inscription en base n'ont pas réussi.
 */
export function importFile(parentType: ParentType, parentId: string, picked: Picked, currentCount: number): StoredFile {
  if (currentCount >= MAX_FILES_PER_RECORD) throw new FileError(mark("Cette fiche a déjà 20 fichiers."));
  const source = new File(picked.uri);
  const name = (picked.name || source.name || "document").slice(0, 200);
  const mime = detectMime(picked.mime, name);
  if (!mime) throw new FileError(mark("Format non pris en charge : PDF, JPEG, PNG ou HEIC uniquement."));
  const size = picked.size ?? source.size ?? 0;
  if (size <= 0) throw new FileError(mark("Le fichier est vide ou illisible."));
  if (size > MAX_FILE_BYTES) throw new FileError(mark("Fichier trop lourd : 15 Mo au maximum."));

  const storedName = `${randomUUID()}.${EXTENSIONS[mime]}`;
  const target = storedFile(storedName);
  source.copySync(target);
  let stored: StoredFile;
  try {
    stored = write((r) => r.addFile({ parent_type: parentType, parent_id: parentId, name, mime, size_bytes: size, stored_name: storedName }));
  } catch (e) {
    if (target.exists) target.delete();
    throw e;
  }
  // Copie temporaire laissée par le sélecteur : inutile une fois le fichier rangé, on ne la laisse pas traîner.
  try {
    if (source.uri.startsWith(Paths.cache.uri) && source.exists) source.delete();
  } catch {
    // Le système videra le cache de toute façon.
  }
  return stored;
}

/** Efface du téléphone les fichiers d'une fiche supprimée. Un fichier déjà absent n'est pas une erreur. */
export function deleteStored(files: Pick<StoredFile, "stored_name">[]): void {
  for (const f of files) {
    const file = storedFile(f.stored_name);
    if (file.exists) file.delete();
  }
}

export function removeFile(id: string): void {
  const file = write((r) => r.removeFile(id));
  if (file) deleteStored([file]);
}

/** Supprime une fiche et ses fichiers. */
export function removeRecord(parentType: ParentType, id: string): void {
  deleteStored(write((r) => r.remove(parentType, id)));
}
