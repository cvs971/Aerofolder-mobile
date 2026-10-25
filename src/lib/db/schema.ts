import type { Db } from "./types";

/**
 * Migrations de la base locale, appliquées dans l'ordre et repérées par PRAGMA user_version.
 * Ne jamais modifier une migration publiée : en ajouter une nouvelle à la fin.
 * Les listes (catégories, familles) sont stockées en JSON.
 */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE licences (
    id TEXT PRIMARY KEY,
    licence_number TEXT NOT NULL,
    authority TEXT NOT NULL,
    categories TEXT NOT NULL DEFAULT '[]',
    limitations TEXT,
    issued_on TEXT,
    expires_on TEXT,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE qualifications (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    designation TEXT NOT NULL,
    manufacturer TEXT,
    categories TEXT NOT NULL DEFAULT '[]',
    obtained_on TEXT,
    expires_on TEXT,
    notes TEXT,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE certificates (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    provider TEXT,
    kind TEXT NOT NULL CHECK (kind IN ('initial', 'recurrent')),
    trained_on TEXT NOT NULL,
    expires_on TEXT,
    certificate_number TEXT,
    level_label TEXT,
    notes TEXT,
    family_ids TEXT NOT NULL DEFAULT '[]',
    archived_at TEXT,
    archive_reason TEXT CHECK (archive_reason IS NULL OR archive_reason IN ('manual', 'replaced')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (kind = 'recurrent' OR archived_at IS NULL)
  );
  CREATE TABLE experiences (
    id TEXT PRIMARY KEY,
    material_kind TEXT NOT NULL,
    material_kind_label TEXT,
    designation TEXT NOT NULL,
    manufacturer TEXT,
    variant TEXT,
    categories TEXT NOT NULL DEFAULT '[]',
    title TEXT NOT NULL,
    employer TEXT,
    started_on TEXT,
    ended_on TEXT,
    notes TEXT,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE other_documents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    issuer TEXT,
    issued_on TEXT,
    expires_on TEXT,
    notes TEXT,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE files (
    id TEXT PRIMARY KEY,
    parent_type TEXT NOT NULL,
    parent_id TEXT NOT NULL,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    stored_name TEXT NOT NULL UNIQUE,
    added_at TEXT NOT NULL
  );
  CREATE INDEX files_parent ON files (parent_type, parent_id);
  CREATE TABLE custom_families (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    recurrence_months INTEGER,
    created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX custom_families_name ON custom_families (lower(name));
  CREATE TABLE family_prefs (
    family_id TEXT PRIMARY KEY,
    visible INTEGER NOT NULL DEFAULT 1,
    recurrence_overridden INTEGER NOT NULL DEFAULT 0,
    recurrence_months INTEGER
  );
  `,
  // 2 : suivi aligné sur la version web.
  //  - recyclages de qualification (certificats rattachés à une qualification) ;
  //  - expérience rangée par matériel : chaque ancienne fiche devient un justificatif (même identifiant,
  //    ses fichiers restent rattachés) sous un matériel créé par type et désignation. Rien n'est perdu.
  `
  ALTER TABLE qualifications ADD COLUMN recurrence_months INTEGER;
  ALTER TABLE certificates ADD COLUMN qualification_id TEXT;
  CREATE INDEX certificates_qualification ON certificates (qualification_id);

  CREATE TABLE materials (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    kind_label TEXT,
    designation TEXT NOT NULL,
    manufacturer TEXT,
    variant TEXT,
    notes TEXT,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE experience_records (
    id TEXT PRIMARY KEY,
    material_id TEXT NOT NULL REFERENCES materials (id),
    categories TEXT NOT NULL DEFAULT '[]',
    title TEXT NOT NULL,
    employer TEXT,
    started_on TEXT,
    ended_on TEXT,
    notes TEXT,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX experience_records_material ON experience_records (material_id);

  INSERT INTO materials (id, kind, kind_label, designation, manufacturer, variant, notes, archived_at, created_at, updated_at)
  SELECT 'm-' || min(id), material_kind, max(material_kind_label), min(designation), max(manufacturer), max(variant), NULL,
         CASE WHEN count(*) = count(archived_at) THEN max(archived_at) END, min(created_at), max(updated_at)
    FROM experiences
   GROUP BY material_kind, lower(designation);

  INSERT INTO experience_records (id, material_id, categories, title, employer, started_on, ended_on, notes, archived_at, created_at, updated_at)
  SELECT e.id, m.id, e.categories, e.title, e.employer, e.started_on, e.ended_on, e.notes, e.archived_at, e.created_at, e.updated_at
    FROM experiences e
    JOIN materials m ON m.kind = e.material_kind AND lower(m.designation) = lower(e.designation);

  DROP TABLE experiences;
  `,
  // 3 : une licence remplacée s'archive, comme les fiches des autres rubriques.
  `
  ALTER TABLE licences ADD COLUMN archived_at TEXT;
  `,
  // 4 : fichier d'une fiche archivée conservé seulement dans le dossier cloud (chemin sous « AeroFolder/»).
  `
  ALTER TABLE files ADD COLUMN cloud_path TEXT;
  `,
  // 5 : carte APRS (approbation pour remise en service délivrée par l'organisme Part-145).
  `
  CREATE TABLE aprs_cards (
    id TEXT PRIMARY KEY,
    card_number TEXT NOT NULL,
    organisation TEXT NOT NULL,
    categories TEXT NOT NULL DEFAULT '[]',
    scope TEXT,
    issued_on TEXT,
    expires_on TEXT,
    notes TEXT,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  `,
];

/** Plus ancien schéma dont une sauvegarde se restaure encore : le schéma 3 n'ajoute qu'une colonne facultative. */
export const MIN_RESTORABLE_SCHEMA = 2;

export const SCHEMA_VERSION = MIGRATIONS.length;

export function migrate(db: Db): void {
  db.exec("PRAGMA foreign_keys = ON;");
  const current = db.get<{ user_version: number }>("PRAGMA user_version")?.user_version ?? 0;
  if (current > SCHEMA_VERSION) {
    throw new Error("La base a été créée par une version plus récente de l'app.");
  }
  for (let v = current; v < SCHEMA_VERSION; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]!);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}
