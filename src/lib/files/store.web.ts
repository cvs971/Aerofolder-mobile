import { randomUUID } from "expo-crypto";
import { Alert } from "react-native";

import { write } from "@/lib/db";
import { FILE_TYPES, MAX_FILE_BYTES, MAX_FILES_PER_RECORD, type FileMime, type ParentType } from "@/lib/dossier/constants";
import type { StoredFile } from "@/lib/dossier/model";
import { mark } from "@/lib/i18n/translate";
import { idbDelete, idbGet, idbPut } from "@/lib/web/idb";

/**
 * Version web : le contenu des fichiers est rangé dans IndexedDB, sous leur nom interne.
 * L'enregistrement en base reste immédiat (comme sur le téléphone) ; la copie du contenu suit aussitôt,
 * et la fiche du fichier est retirée si cette copie échoue.
 */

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

/** Copies en cours : une lecture attend la fin de la copie du même fichier. */
const pending = new Map<string, Promise<void>>();

/** Contenu d'un fichier du dossier, ou null s'il est introuvable. */
export async function readStoredBytes(storedName: string): Promise<Uint8Array | null> {
  await pending.get(storedName)?.catch(() => undefined);
  try {
    return await idbGet("files", storedName);
  } catch {
    return null;
  }
}

export function writeStoredBytes(storedName: string, bytes: Uint8Array): Promise<unknown> {
  return idbPut("files", storedName, bytes);
}

export async function fetchBytes(uri: string): Promise<Uint8Array> {
  const res = await fetch(uri);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Enregistre un fichier choisi sur la fiche. Les vérifications connues d'avance sont faites tout de suite ;
 * la copie du contenu se termine juste après, et un échec est signalé puis annulé.
 */
export function importFile(parentType: ParentType, parentId: string, picked: Picked, currentCount: number): StoredFile {
  if (currentCount >= MAX_FILES_PER_RECORD) throw new FileError(mark("Cette fiche a déjà 20 fichiers."));
  const name = (picked.name || "document").slice(0, 200);
  const mime = detectMime(picked.mime, name);
  if (!mime) throw new FileError(mark("Format non pris en charge : PDF, JPEG, PNG ou HEIC uniquement."));
  if (picked.size !== null && picked.size <= 0) throw new FileError(mark("Le fichier est vide ou illisible."));
  if ((picked.size ?? 0) > MAX_FILE_BYTES) throw new FileError(mark("Fichier trop lourd : 15 Mo au maximum."));

  const storedName = `${randomUUID()}.${EXTENSIONS[mime]}`;
  const stored = write((r) => r.addFile({ parent_type: parentType, parent_id: parentId, name, mime, size_bytes: picked.size ?? 0, stored_name: storedName }));

  const copy = (async () => {
    const bytes = await fetchBytes(picked.uri);
    if (bytes.byteLength === 0) throw new FileError(mark("Le fichier est vide ou illisible."));
    if (bytes.byteLength > MAX_FILE_BYTES) throw new FileError(mark("Fichier trop lourd : 15 Mo au maximum."));
    await writeStoredBytes(storedName, bytes);
  })();
  pending.set(storedName, copy);
  copy
    .catch((e: unknown) => {
      write((r) => r.removeFile(stored.id));
      void idbDelete("files", storedName).catch(() => undefined);
      Alert.alert(name, e instanceof FileError ? e.message : mark("Le fichier n'a pas pu être enregistré."));
    })
    .finally(() => pending.delete(storedName));
  return stored;
}

/** Efface les fichiers d'une fiche supprimée. Un fichier déjà absent n'est pas une erreur. */
export function deleteStored(files: Pick<StoredFile, "stored_name">[]): void {
  for (const f of files) void idbDelete("files", f.stored_name).catch(() => undefined);
}

export function removeFile(id: string): void {
  const file = write((r) => r.removeFile(id));
  if (file) deleteStored([file]);
}

/** Supprime une fiche et ses fichiers. */
export function removeRecord(parentType: ParentType, id: string): void {
  deleteStored(write((r) => r.remove(parentType, id)));
}
