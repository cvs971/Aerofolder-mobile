import { zipSync, type Zippable } from "fflate";
import * as MailComposer from "expo-mail-composer";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { readFileBytes, temporaryCopy } from "@/lib/cloud";
import { mark } from "@/lib/i18n/translate";

import type { Attachment } from "./plan";

export class SendError extends Error {}

const UNAVAILABLE = mark("Un fichier sélectionné est introuvable sur ce téléphone. S'il est archivé dans le cloud, reconnectez votre dossier cloud (Compte → Sauvegarde et cloud).");

/** Dossier temporaire de l'envoi, vidé à chaque préparation : les copies ne s'accumulent pas. */
function sendFolder(): Directory {
  const dir = new Directory(Paths.cache, "envoi");
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true });
  return dir;
}

/** Copies des fichiers sous leur nom lisible, pour que le destinataire ne reçoive pas un nom interne. */
function copies(attachments: Attachment[]): File[] {
  const dir = sendFolder();
  return attachments.map((a) => {
    const copy = temporaryCopy({ ...a.file, name: a.name }, dir);
    if (!copy) throw new SendError(UNAVAILABLE);
    return copy;
  });
}

export async function mailAvailable(): Promise<boolean> {
  try {
    return await MailComposer.isAvailableAsync();
  } catch {
    return false;
  }
}

export type MailOutcome = "sent" | "saved" | "cancelled" | "unknown";

/**
 * Ouvre la messagerie du téléphone avec les pièces jointes. Le statut vient de la messagerie :
 * sur Android il est toujours inconnu, et l'app ne prétend donc jamais que l'e-mail est parti.
 */
export async function composeMail(attachments: Attachment[], o: { recipients: string[]; subject: string; body: string }): Promise<MailOutcome> {
  const files = copies(attachments);
  const r = await MailComposer.composeAsync({ recipients: o.recipients, subject: o.subject, body: o.body, attachments: files.map((f) => f.uri) });
  switch (r.status) {
    case MailComposer.MailComposerStatus.SENT:
      return "sent";
    case MailComposer.MailComposerStatus.SAVED:
      return "saved";
    case MailComposer.MailComposerStatus.CANCELLED:
      return "cancelled";
    default:
      return "unknown";
  }
}

/** Regroupe les fichiers dans un ZIP et ouvre le menu de partage (Gmail, Outlook, WhatsApp, Fichiers…). */
export async function shareAsZip(attachments: Attachment[], zipName: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new SendError(mark("Le partage de fichiers n'est pas disponible sur cet appareil."));
  const entries: Zippable = {};
  for (const a of attachments) {
    const bytes = readFileBytes(a.file);
    if (!bytes) throw new SendError(UNAVAILABLE);
    entries[a.name] = [bytes, { level: 0 }];
  }
  const zip = new File(sendFolder(), zipName);
  zip.create();
  zip.write(zipSync(entries));
  await Sharing.shareAsync(zip.uri, { mimeType: "application/zip", UTI: "public.zip-archive" });
}

/** Un seul fichier : partagé tel quel, sans ZIP. */
export async function shareSingle(attachment: Attachment): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new SendError(mark("Le partage de fichiers n'est pas disponible sur cet appareil."));
  const [file] = copies([attachment]);
  await Sharing.shareAsync(file!.uri, { mimeType: attachment.file.mime });
}
