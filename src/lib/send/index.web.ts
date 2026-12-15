import { zipSync, type Zippable } from "fflate";

import { shareOrDownload } from "@/components/web-dialogs";
import { readStoredBytes } from "@/lib/files/store.web";
import { mark } from "@/lib/i18n/translate";

import type { Attachment } from "./plan";

/**
 * Version web : pas d'accès direct à l'app Mail avec pièces jointes depuis un navigateur.
 * L'envoi passe par le menu de partage de l'iPhone (Mail, Gmail, WhatsApp, Fichiers…).
 */

export class SendError extends Error {}

const UNAVAILABLE = mark("Un fichier sélectionné est introuvable sur ce téléphone. S'il est archivé dans le cloud, reconnectez votre dossier cloud (Compte → Sauvegarde et cloud).");

export async function mailAvailable(): Promise<boolean> {
  return false;
}

export type MailOutcome = "sent" | "saved" | "cancelled" | "unknown";

export async function composeMail(_attachments: Attachment[], _o: { recipients: string[]; subject: string; body: string }): Promise<MailOutcome> {
  return "unknown";
}

async function bytesOf(a: Attachment): Promise<Uint8Array> {
  const bytes = await readStoredBytes(a.file.stored_name);
  if (!bytes) throw new SendError(UNAVAILABLE);
  return bytes;
}

/** Regroupe les fichiers dans un ZIP et ouvre le menu de partage. */
export async function shareAsZip(attachments: Attachment[], zipName: string): Promise<void> {
  const entries: Zippable = {};
  for (const a of attachments) entries[a.name] = [await bytesOf(a), { level: 0 }];
  await shareOrDownload(zipSync(entries), zipName, "application/zip");
}

/** Un seul fichier : partagé tel quel, sans ZIP. */
export async function shareSingle(attachment: Attachment): Promise<void> {
  await shareOrDownload(await bytesOf(attachment), attachment.name, attachment.file.mime);
}
