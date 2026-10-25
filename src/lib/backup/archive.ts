import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { z } from "zod";

import { PARENT_TABLE, TABLES, type Snapshot, type TableName } from "@/lib/db/repo";
import { MIN_RESTORABLE_SCHEMA } from "@/lib/db/schema";
import { FILE_TYPES, MAX_FILE_BYTES, PARENT_TYPES } from "@/lib/dossier/constants";
import { isIsoDate } from "@/lib/dossier/dates";
import type { StoredFile } from "@/lib/dossier/model";
import {
  certificateSchema,
  experienceRecordSchema,
  aprsCardSchema,
  licenceSchema,
  materialSchema,
  otherDocumentSchema,
  qualificationSchema,
  qualificationTrainingSchema,
  validate,
} from "@/lib/dossier/validation";
import { mark } from "@/lib/i18n/translate";

import { isoDay, safeFileName, safeSegment, UniquePaths } from "./format";

/**
 * Sauvegarde complète du dossier dans un seul ZIP, lisible sans l'app :
 *   - « AeroFolder - Récapitulatif.pdf » ;
 *   - un dossier par rubrique, puis par fiche, avec les fichiers sous leur vrai nom ;
 *   - « aerofolder-donnees.json » : les données, qui permettent la restauration.
 * Une sauvegarde est un fichier venu de l'extérieur : tout son contenu est revalidé avant restauration.
 */

export const BACKUP_FORMAT = "aerofolder-mobile-sauvegarde";
export const BACKUP_VERSION = 1;
export const MANIFEST_NAME = "aerofolder-donnees.json";
/** Taille maximale d'une sauvegarde à restaurer (elle est entièrement lue en mémoire). */
export const MAX_BACKUP_BYTES = 400 * 1024 * 1024;

export class BackupError extends Error {}

export type BackupLabels = {
  summaryName: string;
  rubric: Record<TableName, string>;
};

/** Intitulé d'une fiche seule (sans son rattachement). */
export function recordLabel(table: TableName, row: Record<string, unknown>): string {
  const day = (k: string) => isoDay(row[k] as string | null);
  switch (table) {
    case "licences":
      return [row.licence_number, row.authority].filter(Boolean).join(" - ");
    case "aprs_cards":
      return [row.card_number, row.organisation].filter(Boolean).join(" - ");
    case "qualifications":
    case "materials":
      return [row.designation, row.variant].filter(Boolean).join(" ");
    case "certificates":
      return [row.title, day("trained_on") && `(${day("trained_on")})`].filter(Boolean).join(" ");
    case "experience_records":
      return [row.title, day("started_on") && `(${day("started_on")})`].filter(Boolean).join(" ");
    case "other_documents":
      return String(row.title);
  }
}

/**
 * Dossier d'une fiche dans l'archive : « Rubrique/Fiche », et pour une fiche rattachée
 * « Expérience/Matériel/Justificatif » ou « Qualifications/Qualification/Recyclage ».
 */
export function folderResolver(s: Snapshot, labels: BackupLabels) {
  const name = (table: TableName, row: { id: string }) => safeSegment(recordLabel(table, row as unknown as Record<string, unknown>), row.id);
  const materials = new Map(s.materials.map((m) => [m.id, m]));
  const qualifications = new Map(s.qualifications.map((q) => [q.id, q]));
  return (table: TableName, row: { id: string } & Record<string, unknown>): string => {
    const rubric = safeSegment(labels.rubric[table], table);
    if (table === "experience_records") {
      const m = materials.get(row.material_id as string);
      return `${rubric}/${m ? `${name("materials", m)}/` : ""}${name(table, row)}`;
    }
    if (table === "certificates" && row.qualification_id) {
      const q = qualifications.get(row.qualification_id as string);
      return `${safeSegment(labels.rubric.qualifications, "qualifications")}/${q ? `${name("qualifications", q)}/` : ""}${name(table, row)}`;
    }
    return `${rubric}/${name(table, row)}`;
  };
}

type FileEntry = StoredFile & { path: string };

type Manifest = {
  format: typeof BACKUP_FORMAT;
  version: number;
  schema_version: number;
  exported_at: string;
  app_version: string;
  data: Omit<Snapshot, "files"> & { files: FileEntry[] };
};

const STORE = { level: 0 } as const; // images et PDF sont déjà compressés

/**
 * Construit l'archive. Un fichier absent du téléphone n'est pas inventé : il est signalé dans
 * `missing` et retiré des données, pour que la restauration reste cohérente.
 */
export function buildBackup(o: {
  snapshot: Snapshot;
  readFile: (storedName: string) => Uint8Array | null;
  summaryPdf: Uint8Array | null;
  labels: BackupLabels;
  schemaVersion: number;
  appVersion: string;
  now: string;
}): { zip: Uint8Array; missing: StoredFile[]; fileCount: number } {
  const paths = new UniquePaths();
  const entries: Zippable = {};
  const missing: StoredFile[] = [];
  const files: FileEntry[] = [];

  if (o.summaryPdf) entries[paths.take(safeFileName(o.labels.summaryName, "recapitulatif.pdf"))] = [o.summaryPdf, STORE];

  const folderOf = folderResolver(o.snapshot, o.labels);
  const recordFolders = new Map<string, string>();
  for (const table of TABLES) {
    for (const row of o.snapshot[table]) recordFolders.set(row.id, folderOf(table, row as unknown as { id: string } & Record<string, unknown>));
  }

  for (const f of o.snapshot.files) {
    const bytes = o.readFile(f.stored_name);
    const folder = recordFolders.get(f.parent_id);
    if (!bytes || !folder) {
      missing.push(f);
      continue;
    }
    const path = paths.take(`${folder}/${safeFileName(f.name, f.stored_name)}`);
    entries[path] = [bytes, STORE];
    files.push({ ...f, size_bytes: bytes.byteLength, path });
  }

  const manifest: Manifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schema_version: o.schemaVersion,
    exported_at: o.now,
    app_version: o.appVersion,
    data: { ...o.snapshot, files },
  };
  entries[MANIFEST_NAME] = strToU8(JSON.stringify(manifest, null, 1));
  return { zip: zipSync(entries), missing, fileCount: files.length };
}

/* ---- Lecture et validation ---- */

const ID = z.string().regex(/^[\w-]{1,64}$/);
const FAMILY_ID = z.string().regex(/^(ref:[a-z_]{1,40}|[\w-]{1,64})$/);
const TIMESTAMP = z.string().refine((v) => !Number.isNaN(Date.parse(v)));
/** Nom interne d'un fichier : jamais de chemin, seulement un identifiant et une extension connue. */
const STORED_NAME = z.string().regex(/^[\w-]{1,64}\.(pdf|jpg|png|heic)$/);

const meta = z.object({ id: ID, created_at: TIMESTAMP, updated_at: TIMESTAMP });
const archived = z.object({ archived_at: TIMESTAMP.nullable() });

const fileSchema = z.object({
  id: ID,
  parent_type: z.enum(PARENT_TYPES),
  parent_id: ID,
  name: z.string().min(1).max(200),
  mime: z.enum(Object.keys(FILE_TYPES) as [keyof typeof FILE_TYPES, ...(keyof typeof FILE_TYPES)[]]),
  size_bytes: z.number().int().min(1).max(MAX_FILE_BYTES),
  stored_name: STORED_NAME,
  added_at: TIMESTAMP,
  path: z.string().min(1).max(600),
});

const manifestSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.number().int(),
  schema_version: z.number().int(),
  exported_at: TIMESTAMP,
  app_version: z.string().max(40),
  data: z.object({
    // Une sauvegarde antérieure à la carte APRS n'a pas cette rubrique : elle est alors vide.
    ...(Object.fromEntries(TABLES.map((t) => [t, t === "aprs_cards" ? z.array(z.record(z.string(), z.unknown())).default([]) : z.array(z.record(z.string(), z.unknown()))])) as Record<
      TableName,
      z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>>
    >),
    files: z.array(fileSchema),
    custom_families: z.array(z.object({ id: ID, name: z.string().trim().min(1).max(80), recurrence_months: z.number().int().min(1).max(240).nullable(), created_at: TIMESTAMP })),
    family_prefs: z.array(
      z.object({ family_id: FAMILY_ID, visible: z.boolean(), recurrence_overridden: z.boolean(), recurrence_months: z.number().int().min(1).max(240).nullable() }),
    ),
  }),
});

const ROW_SCHEMAS = {
  licences: licenceSchema,
  aprs_cards: aprsCardSchema,
  qualifications: qualificationSchema,
  certificates: certificateSchema,
  materials: materialSchema,
  experience_records: experienceRecordSchema,
  other_documents: otherDocumentSchema,
} as const;

/** Schéma d'une fiche : un recyclage de qualification suit ses propres règles (pas de famille). */
function rowSchema(table: TableName, raw: Record<string, unknown>) {
  return table === "certificates" && raw.qualification_id ? qualificationTrainingSchema : ROW_SCHEMAS[table];
}

function fail(message: string): never {
  throw new BackupError(message);
}

/** Une fiche de la sauvegarde, revalidée avec les mêmes règles que les formulaires. */
function parseRow(table: TableName, raw: Record<string, unknown>): Record<string, unknown> {
  const head = meta.safeParse(raw);
  if (!head.success) fail(mark("La sauvegarde contient une fiche invalide."));
  const body = validate(rowSchema(table, raw), raw);
  if (!body.ok) fail(mark("La sauvegarde contient une fiche invalide."));
  const row: Record<string, unknown> = { ...body.data, ...head.data };
  const a = archived.safeParse({ archived_at: raw.archived_at ?? null });
  if (!a.success) fail(mark("La sauvegarde contient une fiche invalide."));
  row.archived_at = a.data.archived_at;
  if (table === "certificates") {
    const reason = raw.archive_reason ?? null;
    if (![null, "manual", "replaced"].includes(reason as string | null)) fail(mark("La sauvegarde contient une fiche invalide."));
    if (row.kind === "initial" && row.archived_at) fail(mark("La sauvegarde contient une fiche invalide."));
    row.archive_reason = row.archived_at ? (reason ?? "manual") : null;
  }
  return row;
}

export type ParsedBackup = {
  snapshot: Snapshot;
  /** Contenu de chaque fichier, par nom interne. */
  files: Map<string, Uint8Array>;
  exportedAt: string;
  schemaVersion: number;
};

/** Lit et vérifie une sauvegarde. Ne modifie rien : la restauration se fait ensuite, en bloc. */
export function parseBackup(zip: Uint8Array, currentSchemaVersion: number, maxBytes = MAX_BACKUP_BYTES): ParsedBackup {
  let entries: Record<string, Uint8Array>;
  // Taille décompressée bornée avant d'allouer quoi que ce soit : un ZIP piégé ne peut pas saturer la mémoire.
  let total = 0;
  const tooBig = mark("Sauvegarde trop volumineuse pour être restaurée sur ce téléphone.");
  try {
    entries = unzipSync(zip, {
      filter: (f) => {
        total += f.originalSize;
        if (total > maxBytes) throw new BackupError(tooBig);
        return true;
      },
    });
  } catch (e) {
    return fail(e instanceof BackupError ? e.message : mark("Ce fichier n'est pas une archive ZIP lisible."));
  }
  const raw = entries[MANIFEST_NAME];
  if (!raw) fail(mark("Ce ZIP n'est pas une sauvegarde AeroFolder."));
  let json: unknown;
  try {
    json = JSON.parse(strFromU8(raw!));
  } catch {
    return fail(mark("Les données de la sauvegarde sont illisibles."));
  }
  const parsed = manifestSchema.safeParse(json);
  if (!parsed.success) {
    const isOurs = typeof json === "object" && json !== null && (json as { format?: unknown }).format === BACKUP_FORMAT;
    return fail(isOurs ? mark("Les données de la sauvegarde sont invalides.") : mark("Ce ZIP n'est pas une sauvegarde AeroFolder."));
  }
  const m = parsed.data;
  if (m.version > BACKUP_VERSION || m.schema_version > currentSchemaVersion) {
    fail(mark("Cette sauvegarde vient d'une version plus récente de l'app. Mettez l'app à jour pour la restaurer."));
  }
  // Les schémas antérieurs à MIN_RESTORABLE_SCHEMA n'ont existé qu'en version de test ; les suivants restent compatibles.
  if (m.schema_version < MIN_RESTORABLE_SCHEMA) fail(mark("Cette sauvegarde vient d'une version de test antérieure et ne peut pas être restaurée."));

  const snapshot = {
    custom_families: m.data.custom_families,
    family_prefs: m.data.family_prefs,
    files: [] as StoredFile[],
  } as unknown as Snapshot;
  const ids = new Set<string>();
  const idsOf = new Map<TableName, Set<string>>();
  for (const table of TABLES) {
    const rows = m.data[table].map((r) => parseRow(table, r));
    for (const r of rows) {
      if (ids.has(r.id as string)) fail(mark("La sauvegarde contient des fiches en double."));
      ids.add(r.id as string);
    }
    idsOf.set(table, new Set(rows.map((r) => r.id as string)));
    (snapshot as unknown as Record<string, unknown>)[table] = rows;
  }
  // Chaque rattachement doit viser une fiche de la bonne rubrique.
  const incoherent = mark("La sauvegarde est incohérente : un fichier n'a pas de fiche.");
  for (const r of snapshot.experience_records) if (!idsOf.get("materials")!.has(r.material_id)) fail(incoherent);
  for (const c of snapshot.certificates) if (c.qualification_id && !idsOf.get("qualifications")!.has(c.qualification_id)) fail(incoherent);

  const files = new Map<string, Uint8Array>();
  for (const f of m.data.files) {
    const bytes = entries[f.path];
    if (!bytes || bytes.byteLength !== f.size_bytes) fail(mark("Un fichier de la sauvegarde est manquant ou abîmé."));
    if (!idsOf.get(PARENT_TABLE[f.parent_type])!.has(f.parent_id) || files.has(f.stored_name)) fail(incoherent);
    const { path: _path, ...stored } = f;
    void _path;
    snapshot.files.push(stored);
    files.set(f.stored_name, bytes!);
  }

  return { snapshot, files, exportedAt: m.exported_at, schemaVersion: m.schema_version };
}

/** Nom proposé pour l'archive : « AeroFolder - sauvegarde 2026-10-23.zip ». */
export function backupFileName(nowIso: string): string {
  const day = isIsoDate(nowIso.slice(0, 10)) ? nowIso.slice(0, 10) : "sauvegarde";
  return `AeroFolder - sauvegarde ${day}.zip`;
}
