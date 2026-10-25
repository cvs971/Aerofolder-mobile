import { folderResolver, type BackupLabels } from "@/lib/backup/archive";
import { safeFileName, safeSegment, UniquePaths } from "@/lib/backup/format";
import { TABLES, type Snapshot } from "@/lib/db/repo";

/**
 * Copie du dossier dans le cloud de l'utilisateur, rangé comme la sauvegarde ZIP :
 *   AeroFolder/Licence/<licence>/fichier.pdf, AeroFolder/Qualifications/<qualification>/…
 * Logique pure : testée dans tests/cloud.test.ts.
 */

export const CLOUD_ROOT = "AeroFolder";

/** `cloudPath` : le fichier n'est plus que dans le cloud, à ce chemin (fiche archivée). */
export type CloudFile = { id: string; path: string; storedName: string; size: number; mime: string; cloudPath: string | null; archived: boolean };
export type CloudPlan = { folders: string[]; files: CloudFile[] };

/** Ce qui a déjà été copié : chemin → signature du fichier copié. */
export type CopiedState = Record<string, string>;

export function signature(f: Pick<CloudFile, "storedName" | "size">): string {
  return `${f.storedName}:${f.size}`;
}

/** Dossiers à créer (rubriques toujours présentes, puis une par fiche) et fichiers à y copier. */
export function cloudPlan(s: Snapshot, labels: BackupLabels): CloudPlan {
  const folderOf = folderResolver(s, labels);
  const folders = new Set<string>();
  for (const table of TABLES) if (table !== "experience_records") folders.add(safeSegment(labels.rubric[table], table));

  const recordFolders = new Map<string, string>();
  for (const table of TABLES) {
    for (const row of s[table]) {
      const folder = folderOf(table, row as unknown as { id: string } & Record<string, unknown>);
      recordFolders.set(row.id, folder);
      folders.add(folder);
    }
  }

  // Les fichiers déjà partis dans le cloud gardent leur chemin : aucun autre fichier ne doit l'écraser.
  const paths = new UniquePaths();
  for (const f of s.files) if (f.cloud_path) paths.take(f.cloud_path);
  const archived = archivedParentIds(s);
  const files: CloudFile[] = [];
  for (const f of s.files) {
    const folder = recordFolders.get(f.parent_id);
    if (!folder) continue;
    const path = f.cloud_path ?? paths.take(`${folder}/${safeFileName(f.name, f.stored_name)}`);
    files.push({ id: f.id, path, storedName: f.stored_name, size: f.size_bytes, mime: f.mime, cloudPath: f.cloud_path ?? null, archived: archived.has(f.parent_id) });
  }

  // Les dossiers parents d'abord : « Expérience » avant « Expérience/A320 ».
  const all = new Set<string>();
  for (const folder of folders) {
    const parts = folder.split("/");
    for (let i = 1; i <= parts.length; i++) all.add(parts.slice(0, i).join("/"));
  }
  return { folders: [...all].sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b)), files };
}

/**
 * Fiches dont les fichiers vont aux archives du cloud : fiche archivée, recyclage d'une qualification
 * archivée, justificatif d'un matériel archivé.
 */
export function archivedParentIds(s: Snapshot): Set<string> {
  const ids = new Set<string>();
  for (const table of TABLES) for (const row of s[table]) if (row.archived_at) ids.add(row.id);
  for (const c of s.certificates) if (c.qualification_id && ids.has(c.qualification_id)) ids.add(c.id);
  for (const r of s.experience_records) if (ids.has(r.material_id)) ids.add(r.id);
  return ids;
}

/** Fichiers à copier : présents sur le téléphone, et nouveaux, modifiés ou disparus du cloud. Rien n'est jamais effacé du cloud. */
export function filesToCopy(plan: CloudPlan, copied: CopiedState, existsInCloud: (path: string) => boolean): CloudFile[] {
  return plan.files.filter((f) => !f.cloudPath && (copied[f.path] !== signature(f) || !existsInCloud(f.path)));
}

/** Fichiers d'archives encore sur le téléphone : à retirer, une fois leur copie dans le cloud vérifiée. */
export function filesToOffload(plan: CloudPlan): CloudFile[] {
  return plan.files.filter((f) => f.archived && !f.cloudPath);
}

/** Fichiers dont la fiche a été restaurée : à ramener du cloud sur le téléphone. */
export function filesToBringBack(plan: CloudPlan): CloudFile[] {
  return plan.files.filter((f) => !f.archived && f.cloudPath);
}
