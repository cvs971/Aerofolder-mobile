import { recordLabel } from "@/lib/backup/archive";
import { safeFileName, safeSegment, UniquePaths } from "@/lib/backup/format";
import { TABLES, type Snapshot, type TableName } from "@/lib/db/repo";
import type { StoredFile } from "@/lib/dossier/model";

/**
 * Préparation d'un envoi : l'utilisateur coche des fichiers, l'app les joint à un e-mail rédigé dans
 * SA messagerie (rien ne passe par un serveur AeroFolder). Logique pure, testée.
 */

/** Au-delà, beaucoup de messageries refusent le message (Gmail 25 Mo, Outlook 20 Mo, encodage compris). */
export const MAIL_WARN_BYTES = 18 * 1024 * 1024;

export type SendableRecord = {
  table: TableName;
  id: string;
  title: string;
  archived: boolean;
  files: StoredFile[];
};

/** Fiches qui ont au moins un fichier, par rubrique, dans l'ordre du dossier. */
export function sendableRecords(s: Snapshot): SendableRecord[] {
  const byParent = new Map<string, StoredFile[]>();
  for (const f of s.files) byParent.set(f.parent_id, [...(byParent.get(f.parent_id) ?? []), f]);
  const materials = new Map(s.materials.map((m) => [m.id, m]));
  const qualifications = new Map(s.qualifications.map((q) => [q.id, q]));
  /** Intitulé lisible : un justificatif porte le nom de son matériel, un recyclage celui de sa qualification. */
  const title = (table: TableName, row: Record<string, unknown>) => {
    const own = recordLabel(table, row);
    if (table === "experience_records") {
      const m = materials.get(row.material_id as string);
      return m ? `${m.designation} - ${own}` : own;
    }
    if (table === "certificates" && row.qualification_id) {
      const q = qualifications.get(row.qualification_id as string);
      return q ? `${q.designation} - ${own}` : own;
    }
    return own;
  };
  const out: SendableRecord[] = [];
  for (const table of TABLES) {
    for (const row of s[table]) {
      const files = byParent.get(row.id);
      if (!files?.length) continue;
      out.push({
        table,
        id: row.id,
        title: title(table, row as unknown as Record<string, unknown>),
        archived: Boolean((row as { archived_at?: string | null }).archived_at),
        files,
      });
    }
  }
  return out;
}

export type Attachment = { file: StoredFile; name: string; recordTitle: string };

/**
 * Noms des pièces jointes : « Intitulé de la fiche - nom du fichier.pdf », lisibles par le destinataire
 * (jamais le nom interne), valables partout et sans doublon.
 */
export function attachmentsFor(records: SendableRecord[], selected: Set<string>): Attachment[] {
  const names = new UniquePaths();
  const out: Attachment[] = [];
  for (const r of records) {
    for (const f of r.files) {
      if (!selected.has(f.id)) continue;
      const base = safeFileName(f.name, f.stored_name, 60);
      const name = names.take(safeFileName(`${safeSegment(r.title, "document", 50)} - ${base}`, f.stored_name, 110));
      out.push({ file: f, name, recordTitle: r.title });
    }
  }
  return out;
}

export function totalBytes(attachments: Attachment[]): number {
  return attachments.reduce((n, a) => n + a.file.size_bytes, 0);
}

/** Corps du message proposé (modifiable dans la messagerie). */
export function mailBody(attachments: Attachment[], t: (text: string, vars?: Record<string, string | number>) => string): string {
  const titles = [...new Set(attachments.map((a) => a.recordTitle))];
  return [t("Bonjour,"), "", t("Veuillez trouver ci-joint les documents suivants :"), ...titles.map((title) => `- ${title}`), "", t("Cordialement,")].join("\n");
}

