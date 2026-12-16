import type { ParentType } from "@/lib/dossier/constants";
import { effectiveFamilies, familyExpiry, previousRecurrences, qualificationExpiryOf, type CustomFamily, type FamilyPref } from "@/lib/dossier/families";
import type { AprsCard, Certificate, ExperienceRecord, Input, Licence, Material, OtherDocument, Qualification, StoredFile } from "@/lib/dossier/model";
import { certificateGroup, expiryStatus, type ExpiryStatus } from "@/lib/dossier/status";
import { mark } from "@/lib/i18n/translate";

import type { Clock, Db, SqlValue } from "./types";

/**
 * Accès aux fiches du dossier. Aucune requête n'assemble de texte saisi : toutes les valeurs passent
 * en paramètres. Les noms de tables et de colonnes viennent uniquement des constantes ci-dessous.
 */

type Tables = {
  licences: Licence;
  aprs_cards: AprsCard;
  qualifications: Qualification;
  certificates: Certificate;
  materials: Material;
  experience_records: ExperienceRecord;
  other_documents: OtherDocument;
};
export type TableName = keyof Tables;

/** Nombre de rubriques du dossier (Licence, Carte APRS, Qualifications, Formations, Expérience, Autres documents). */
export const RUBRIC_COUNT = 6;

/** Tables du dossier, dans l'ordre des rubriques (un matériel avant ses justificatifs). */
export const TABLES = ["licences", "aprs_cards", "qualifications", "certificates", "materials", "experience_records", "other_documents"] as const satisfies TableName[];

const JSON_COLUMNS: Record<TableName, string[]> = {
  licences: ["categories"],
  aprs_cards: ["categories"],
  qualifications: ["categories"],
  certificates: ["family_ids"],
  materials: [],
  experience_records: ["categories"],
  other_documents: [],
};

/** Ordre d'affichage : le plus récent d'abord, sur la date métier propre à chaque rubrique. */
const ORDER: Record<TableName, string> = {
  licences: "created_at ASC",
  aprs_cards: "coalesce(issued_on, created_at) DESC",
  qualifications: "designation COLLATE NOCASE ASC",
  certificates: "trained_on DESC, created_at DESC",
  materials: "designation COLLATE NOCASE ASC",
  experience_records: "coalesce(ended_on, '9999') DESC, coalesce(started_on, '') DESC, created_at DESC",
  other_documents: "coalesce(issued_on, created_at) DESC",
};

/** Fiches qui portent des fichiers. Un matériel n'en a pas : ce sont ses justificatifs qui en ont. */
export const PARENT_TABLE: Record<ParentType, TableName> = {
  licence: "licences",
  aprs: "aprs_cards",
  qualification: "qualifications",
  certificate: "certificates",
  experience: "experience_records",
  other_document: "other_documents",
};

function decode<T extends TableName>(table: T, row: Record<string, unknown>): Tables[T] {
  const out: Record<string, unknown> = { ...row };
  for (const col of JSON_COLUMNS[table]) out[col] = JSON.parse(String(row[col] ?? "[]"));
  return out as Tables[T];
}

function encode(table: TableName, data: Record<string, unknown>): Record<string, SqlValue> {
  const out: Record<string, SqlValue> = {};
  for (const [k, v] of Object.entries(data)) {
    out[k] = JSON_COLUMNS[table].includes(k) ? JSON.stringify(v ?? []) : (v as SqlValue);
  }
  return out;
}

/** Statuts qui demandent une action (même règle que la version web) : à renouveler, urgent, expiré. */
const NEEDS_ATTENTION = new Set(["renew", "urgent", "expired"]);
const RANK: Record<string, number> = { expired: 0, urgent: 1, renew: 2 };

export function createRepo(db: Db, clock: Clock) {
  function list<T extends TableName>(table: T, o: { archived?: boolean } = {}): Tables[T][] {
    const where = o.archived !== undefined ? `WHERE archived_at IS ${o.archived ? "NOT NULL" : "NULL"}` : "";
    return db.all<Record<string, unknown>>(`SELECT * FROM ${table} ${where} ORDER BY ${ORDER[table]}`).map((r) => decode(table, r));
  }

  function get<T extends TableName>(table: T, id: string): Tables[T] | null {
    const row = db.get<Record<string, unknown>>(`SELECT * FROM ${table} WHERE id = ?`, [id]);
    return row ? decode(table, row) : null;
  }

  function insert<T extends TableName>(table: T, input: Input<Tables[T]>): Tables[T] {
    const now = clock.now();
    const values = encode(table, { ...input, id: clock.newId(), created_at: now, updated_at: now });
    const cols = Object.keys(values);
    db.run(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, Object.values(values));
    return get(table, values.id as string)!;
  }

  function update<T extends TableName>(table: T, id: string, input: Input<Tables[T]>): Tables[T] {
    const values = encode(table, { ...input, updated_at: clock.now() });
    const cols = Object.keys(values);
    db.run(`UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`, [...Object.values(values), id]);
    const row = get(table, id);
    if (!row) throw new Error(mark("Fiche introuvable."));
    return row;
  }

  function setArchived(table: TableName, id: string, archived: boolean): void {
    if (table === "certificates") {
      const cert = get("certificates", id);
      if (cert?.kind === "initial" && archived) throw new Error(mark("Une formation initiale ne s'archive pas."));
      db.run("UPDATE certificates SET archived_at = ?, archive_reason = ?, updated_at = ? WHERE id = ?", [
        archived ? clock.now() : null,
        archived ? "manual" : null,
        clock.now(),
        id,
      ]);
      return;
    }
    db.run(`UPDATE ${table} SET archived_at = ?, updated_at = ? WHERE id = ?`, [archived ? clock.now() : null, clock.now(), id]);
  }

  function deleteWithFiles(parentType: ParentType, ids: string[], out: StoredFile[]) {
    for (const id of ids) {
      out.push(...listFiles(parentType, id));
      db.run("DELETE FROM files WHERE parent_type = ? AND parent_id = ?", [parentType, id]);
      db.run(`DELETE FROM ${PARENT_TABLE[parentType]} WHERE id = ?`, [id]);
    }
  }

  /**
   * Supprime une fiche et tout ce qui en dépend (recyclages d'une qualification, avec leurs fichiers) ;
   * renvoie les fichiers à effacer du téléphone.
   */
  function remove(parentType: ParentType, id: string): StoredFile[] {
    const files: StoredFile[] = [];
    db.transaction(() => {
      if (parentType === "qualification") deleteWithFiles("certificate", qualificationTrainings(id).map((c) => c.id), files);
      deleteWithFiles(parentType, [id], files);
    });
    return files;
  }

  /** Supprime un matériel avec tous ses justificatifs et leurs fichiers. */
  function removeMaterial(id: string): StoredFile[] {
    const files: StoredFile[] = [];
    db.transaction(() => {
      deleteWithFiles("experience", materialRecords(id).map((r) => r.id), files);
      db.run("DELETE FROM materials WHERE id = ?", [id]);
    });
    return files;
  }

  /* ---- Certificats et recyclages ---- */

  /** Certificats de formation (hors recyclages de qualification, qui appartiennent à leur qualification). */
  function trainingCertificates(): Certificate[] {
    return list("certificates").filter((c) => !c.qualification_id);
  }

  /** Recyclages d'une qualification, du plus récent au plus ancien. */
  function qualificationTrainings(qualificationId: string): Certificate[] {
    return list("certificates").filter((c) => c.qualification_id === qualificationId);
  }

  /**
   * Enregistre un certificat et, sur demande, archive les recyclages précédents qu'il remplace
   * (même famille, ou même qualification). La liste est recalculée ici, jamais reprise de l'écran.
   */
  function saveCertificate(id: string | null, input: Input<Certificate>, archivePrevious: boolean): { certificate: Certificate; archived: string[] } {
    let certificate!: Certificate;
    let archived: string[] = [];
    db.transaction(() => {
      if (id) {
        const before = get("certificates", id);
        if (before && before.qualification_id !== input.qualification_id) throw new Error(mark("Un recyclage ne change pas de qualification."));
      }
      const before = id ? (get("certificates", id)?.family_ids ?? []) : [];
      certificate = id ? update("certificates", id, input) : insert("certificates", input);
      // Une famille où l'on enregistre un certificat redevient visible (nouveau certificat, ou famille ajoutée) :
      // le certificat n'atterrit jamais dans une famille masquée. Masquer reste possible ensuite.
      const hidden = new Set(familyPrefs().filter((p) => !p.visible).map((p) => p.family_id));
      for (const f of certificate.family_ids) if (hidden.has(f) && !before.includes(f)) setFamilyPref(f, { visible: true });
      if (archivePrevious && certificate.kind === "recurrent") {
        const qid = certificate.qualification_id;
        const pool = qid
          ? qualificationTrainings(qid).map((c) => ({ ...c, family_ids: ["qualification"] }))
          : trainingCertificates();
        archived = previousRecurrences(pool, {
          excludeId: certificate.id,
          familyIds: qid ? ["qualification"] : certificate.family_ids,
          trainedOn: certificate.trained_on,
        }).map((c) => c.id);
        for (const old of archived) {
          db.run("UPDATE certificates SET archived_at = ?, archive_reason = 'replaced', updated_at = ? WHERE id = ?", [clock.now(), clock.now(), old]);
        }
      }
    });
    return { certificate, archived };
  }

  /** Échéance d'une qualification : recyclage actuel s'il existe, sinon qualification initiale (règle web). */
  function qualificationExpiry(q: Qualification): string | null {
    return qualificationExpiryOf(q, qualificationTrainings(q.id).find((c) => !c.archived_at));
  }

  /* ---- Familles ---- */

  function familyPrefs(): FamilyPref[] {
    return db
      .all<{ family_id: string; visible: number; recurrence_overridden: number; recurrence_months: number | null }>("SELECT * FROM family_prefs")
      .map((p) => ({ ...p, visible: p.visible === 1, recurrence_overridden: p.recurrence_overridden === 1 }));
  }

  function customFamilies(): CustomFamily[] {
    return db.all<CustomFamily>("SELECT id, name, recurrence_months FROM custom_families ORDER BY name COLLATE NOCASE");
  }

  function families() {
    return effectiveFamilies(familyPrefs(), customFamilies());
  }

  function setFamilyPref(familyId: string, patch: Partial<Omit<FamilyPref, "family_id">>): void {
    const current = familyPrefs().find((p) => p.family_id === familyId) ?? {
      family_id: familyId,
      visible: true,
      recurrence_overridden: false,
      recurrence_months: null,
    };
    const next = { ...current, ...patch };
    db.run(
      `INSERT INTO family_prefs (family_id, visible, recurrence_overridden, recurrence_months) VALUES (?, ?, ?, ?)
       ON CONFLICT (family_id) DO UPDATE SET visible = excluded.visible,
         recurrence_overridden = excluded.recurrence_overridden, recurrence_months = excluded.recurrence_months`,
      [familyId, next.visible ? 1 : 0, next.recurrence_overridden ? 1 : 0, next.recurrence_overridden ? next.recurrence_months : null],
    );
  }

  function createCustomFamily(input: { name: string; recurrence_months: number | null }): CustomFamily {
    const exists = db.get("SELECT 1 FROM custom_families WHERE lower(name) = lower(?)", [input.name]);
    if (exists) throw new Error(mark("Une famille porte déjà ce nom."));
    const id = clock.newId();
    db.run("INSERT INTO custom_families (id, name, recurrence_months, created_at) VALUES (?, ?, ?, ?)", [id, input.name, input.recurrence_months, clock.now()]);
    return { id, ...input };
  }

  function updateCustomFamily(id: string, input: { name: string; recurrence_months: number | null }): void {
    const clash = db.get("SELECT 1 FROM custom_families WHERE lower(name) = lower(?) AND id <> ?", [input.name, id]);
    if (clash) throw new Error(mark("Une famille porte déjà ce nom."));
    db.run("UPDATE custom_families SET name = ?, recurrence_months = ? WHERE id = ?", [input.name, input.recurrence_months, id]);
  }

  /** Nombre de certificats rattachés à une famille. */
  function familyUsage(familyId: string): number {
    return trainingCertificates().filter((c) => c.family_ids.includes(familyId)).length;
  }

  /** Une famille personnelle ne se supprime que si aucun certificat n'y est rattaché. */
  function deleteCustomFamily(id: string): void {
    if (familyUsage(id) > 0) throw new Error(mark("Cette famille est utilisée par des certificats."));
    db.transaction(() => {
      db.run("DELETE FROM custom_families WHERE id = ?", [id]);
      db.run("DELETE FROM family_prefs WHERE family_id = ?", [id]);
    });
  }

  /** Certificats d'une famille, du plus récent au plus ancien. */
  function familyCertificates(familyId: string): Certificate[] {
    return trainingCertificates().filter((c) => c.family_ids.includes(familyId));
  }

  /**
   * Chiffres de chaque famille (comme la liste Formations de la version web) : initiales, recyclages
   * actuels, archives ; « expired » si le recyclage le plus récent non archivé est expiré.
   */
  function familyStats(today: Date = new Date()): Map<string, FamilyStats> {
    const stats = new Map<string, FamilyStats>();
    const latest = new Map<string, Certificate>();
    for (const c of trainingCertificates()) {
      for (const f of c.family_ids) {
        const s = stats.get(f) ?? { initial: 0, current: 0, archive: 0, total: 0, expired: false, initialOn: null, latest: null, certs: [] };
        s[certificateGroup(c)] += 1;
        s.total += 1;
        s.certs.push(c);
        if (c.kind === "initial" && (!s.initialOn || c.trained_on < s.initialOn)) s.initialOn = c.trained_on;
        stats.set(f, s);
        if (c.kind === "recurrent" && !c.archived_at) {
          const cur = latest.get(f);
          if (!cur || c.trained_on > cur.trained_on) latest.set(f, c);
        }
      }
    }
    for (const [f, c] of latest) {
      const s = stats.get(f)!;
      s.expired = expiryStatus(c.expires_on, today).key === "expired";
      s.latest = { trained_on: c.trained_on, expires_on: c.expires_on };
    }
    return stats;
  }

  /* ---- Expérience ---- */

  function materialRecords(materialId: string): ExperienceRecord[] {
    return list("experience_records").filter((r) => r.material_id === materialId);
  }

  /* ---- Fichiers ---- */

  function listFiles(parentType: ParentType, parentId: string): StoredFile[] {
    return db.all<StoredFile>("SELECT * FROM files WHERE parent_type = ? AND parent_id = ? ORDER BY added_at", [parentType, parentId]);
  }

  function allFiles(): StoredFile[] {
    return db.all<StoredFile>("SELECT * FROM files ORDER BY added_at");
  }

  function getFile(id: string): StoredFile | null {
    return db.get<StoredFile>("SELECT * FROM files WHERE id = ?", [id]);
  }

  function addFile(file: Omit<StoredFile, "id" | "added_at">): StoredFile {
    if (!get(PARENT_TABLE[file.parent_type], file.parent_id)) throw new Error(mark("Fiche introuvable."));
    const row: StoredFile = { ...file, id: clock.newId(), added_at: clock.now() };
    db.run(
      "INSERT INTO files (id, parent_type, parent_id, name, mime, size_bytes, stored_name, added_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [row.id, row.parent_type, row.parent_id, row.name, row.mime, row.size_bytes, row.stored_name, row.added_at],
    );
    return row;
  }

  /** Fichier parti dans le cloud (chemin) ou revenu sur le téléphone (null). */
  function setFileCloudPath(id: string, cloudPath: string | null): void {
    db.run("UPDATE files SET cloud_path = ? WHERE id = ?", [cloudPath, id]);
  }

  function removeFile(id: string): StoredFile | null {
    const file = getFile(id);
    db.run("DELETE FROM files WHERE id = ?", [id]);
    return file;
  }

  function fileCounts(): Map<string, number> {
    const rows = db.all<{ parent_id: string; n: number }>("SELECT parent_id, count(*) AS n FROM files GROUP BY parent_id");
    return new Map(rows.map((r) => [r.parent_id, r.n]));
  }

  /** Derniers fichiers ajoutés, toutes rubriques confondues, avec l'intitulé de leur fiche. */
  function recentFiles(limit = 5): RecentFile[] {
    const out: RecentFile[] = [];
    for (const f of db.all<StoredFile>("SELECT * FROM files ORDER BY added_at DESC LIMIT ?", [limit])) {
      out.push({ file: f, title: recordTitle(f.parent_type, f.parent_id) ?? f.name });
    }
    return out;
  }

  function recordTitle(parentType: ParentType, id: string): string | null {
    switch (parentType) {
      case "licence": {
        const l = get("licences", id);
        return l && `${l.licence_number} · ${l.authority}`;
      }
      case "aprs": {
        const a = get("aprs_cards", id);
        return a && `${a.card_number} · ${a.organisation}`;
      }
      case "qualification":
        return get("qualifications", id)?.designation ?? null;
      case "certificate":
        return get("certificates", id)?.title ?? null;
      case "experience": {
        const r = get("experience_records", id);
        const m = r && get("materials", r.material_id);
        return r && (m ? `${m.designation} · ${r.title}` : r.title);
      }
      case "other_document":
        return get("other_documents", id)?.title ?? null;
    }
  }

  /* ---- Échéances et suivi ---- */

  /**
   * Échéances actives, de la plus proche à la plus lointaine (rappels sur le téléphone) :
   * licences, qualifications (échéance de leur recyclage actuel, sinon la leur), recyclages et
   * formations en cours, autres documents.
   */
  function deadlines(today: Date = new Date()): Deadline[] {
    const items: Deadline[] = [];
    for (const l of list("licences", { archived: false })) if (l.expires_on) items.push({ parentType: "licence", id: l.id, title: l.licence_number, expiresOn: l.expires_on });
    for (const a of list("aprs_cards", { archived: false }))
      if (a.expires_on) items.push({ parentType: "aprs", id: a.id, title: a.card_number, expiresOn: a.expires_on });
    for (const q of list("qualifications", { archived: false })) {
      const expiresOn = qualificationExpiry(q);
      if (expiresOn) items.push({ parentType: "qualification", id: q.id, title: q.designation, expiresOn });
    }
    // Formations, même règle que les qualifications : par famille, le recyclage en cours, sinon la formation
    // initiale (échéance calculée avec la périodicité si elle n'est pas saisie).
    const certs = trainingCertificates();
    const seen = new Set<string>();
    for (const f of families()) {
      const due = familyExpiry(certs.filter((c) => c.family_ids.includes(f.id)), f.recurrenceMonths);
      if (!due.cert || !due.expiresOn || seen.has(due.cert.id)) continue;
      seen.add(due.cert.id);
      items.push({ parentType: "certificate", id: due.cert.id, title: due.cert.title, expiresOn: due.expiresOn });
    }
    // Certificat sans famille : sa propre échéance.
    for (const c of certs)
      if (c.family_ids.length === 0 && c.expires_on && certificateGroup(c) !== "archive") items.push({ parentType: "certificate", id: c.id, title: c.title, expiresOn: c.expires_on });
    for (const d of list("other_documents", { archived: false }))
      if (d.expires_on) items.push({ parentType: "other_document", id: d.id, title: d.title, expiresOn: d.expires_on });
    return items.sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
  }

  /**
   * « À traiter », calculé comme dans la version web :
   * - licence à renouveler, urgente ou expirée, et licence sans justificatif ;
   * - qualification selon l'échéance de son recyclage actuel (sinon la sienne) ;
   * - formations : le recyclage le plus récent non archivé de chaque famille AFFICHÉE.
   */
  function attention(today: Date = new Date()): AttentionItem[] {
    const items: AttentionItem[] = [];
    const files = fileCounts();
    for (const l of list("licences", { archived: false })) {
      const st = expiryStatus(l.expires_on, today);
      if (NEEDS_ATTENTION.has(st.key)) items.push({ key: `lic-${l.id}`, parentType: "licence", id: l.id, title: l.licence_number, detail: l.authority, status: st });
      if (!files.has(l.id)) {
        items.push({ key: `lic-file-${l.id}`, parentType: "licence", id: l.id, title: l.licence_number, detail: mark("Aucun justificatif joint"), status: null, label: mark("Justificatif manquant") });
      }
    }
    for (const a of list("aprs_cards", { archived: false })) {
      const st = expiryStatus(a.expires_on, today);
      if (NEEDS_ATTENTION.has(st.key)) items.push({ key: `aprs-${a.id}`, parentType: "aprs", id: a.id, title: a.card_number, detail: a.organisation, status: st });
      if (!files.has(a.id)) {
        items.push({ key: `aprs-file-${a.id}`, parentType: "aprs", id: a.id, title: a.card_number, detail: mark("Aucun justificatif joint"), status: null, label: mark("Justificatif manquant") });
      }
    }
    for (const q of list("qualifications", { archived: false })) {
      const st = expiryStatus(qualificationExpiry(q), today);
      if (NEEDS_ATTENTION.has(st.key)) items.push({ key: `qual-${q.id}`, parentType: "qualification", id: q.id, title: q.designation, detail: mark("Qualification"), status: st });
    }
    const visible = families().filter((f) => f.visible);
    const seen = new Set<string>();
    for (const f of visible) {
      // Même règle que les qualifications : recyclage en cours, sinon formation initiale.
      const due = familyExpiry(familyCertificates(f.id), f.recurrenceMonths);
      if (!due.cert || seen.has(due.cert.id)) continue;
      seen.add(due.cert.id);
      const st = expiryStatus(due.expiresOn, today);
      if (NEEDS_ATTENTION.has(st.key)) items.push({ key: `cert-${due.cert.id}`, parentType: "certificate", id: due.cert.id, title: due.cert.title, detail: f.name, status: st });
    }
    return items.sort((a, b) => (RANK[a.status?.key ?? ""] ?? 3) - (RANK[b.status?.key ?? ""] ?? 3) || (a.status?.days ?? 0) - (b.status?.days ?? 0));
  }

  /** Synthèse des rubriques (page Mon dossier), comme la version web. */
  function summary(today: Date = new Date()) {
    const certs = trainingCertificates();
    const groups = certs.map((c) => certificateGroup(c));
    const licences = list("licences", { archived: false });
    const records = list("experience_records", { archived: false });
    const files = fileCounts();
    const next = licences.filter((l) => l.expires_on).sort((a, b) => a.expires_on!.localeCompare(b.expires_on!))[0];
    const counts = {
      licences: licences.length,
      aprs: list("aprs_cards", { archived: false }).length,
      qualifications: list("qualifications", { archived: false }).length,
      certificates: certs.length,
      materials: list("materials", { archived: false }).length,
      records: records.length,
      others: list("other_documents", { archived: false }).length,
    };
    return {
      ...counts,
      nextLicenceExpiry: next?.expires_on ?? null,
      visibleFamilies: families().filter((f) => f.visible).length,
      initial: groups.filter((g) => g === "initial").length,
      current: groups.filter((g) => g === "current").length,
      archive: groups.filter((g) => g === "archive").length,
      recordsWithoutFile: records.filter((r) => !files.has(r.id)).length,
      /** Rubriques (sur RUBRIC_COUNT) contenant au moins un élément. */
      filled: [counts.licences, counts.aprs, counts.qualifications, counts.certificates, counts.materials + counts.records, counts.others].filter((n) => n > 0).length,
    };
  }

  /* ---- Sauvegarde complète ---- */

  /** Tout le dossier, tel qu'enregistré (fiches, fichiers, familles et réglages). */
  function exportSnapshot(): Snapshot {
    return {
      licences: list("licences"),
      aprs_cards: list("aprs_cards"),
      qualifications: list("qualifications"),
      certificates: list("certificates"),
      materials: list("materials"),
      experience_records: list("experience_records"),
      other_documents: list("other_documents"),
      files: allFiles(),
      custom_families: db.all<SnapshotFamily>("SELECT id, name, recurrence_months, created_at FROM custom_families ORDER BY created_at"),
      family_prefs: familyPrefs(),
    };
  }

  /**
   * Remplace tout le dossier par une sauvegarde déjà validée. Une seule transaction : en cas d'erreur,
   * le dossier actuel reste intact. Chaque lien (fichier, justificatif, recyclage) doit viser une fiche
   * de la sauvegarde.
   */
  function importSnapshot(s: Snapshot): void {
    const inconsistent = () => new Error(mark("La sauvegarde est incohérente : un fichier n'a pas de fiche."));
    const ids = new Map<string, Set<string>>(TABLES.map((t) => [t, new Set(s[t].map((r) => r.id))]));
    for (const f of s.files) if (!ids.get(PARENT_TABLE[f.parent_type])!.has(f.parent_id)) throw inconsistent();
    for (const r of s.experience_records) if (!ids.get("materials")!.has(r.material_id)) throw inconsistent();
    for (const c of s.certificates) if (c.qualification_id && !ids.get("qualifications")!.has(c.qualification_id)) throw inconsistent();
    db.transaction(() => {
      for (const table of ["files", "custom_families", "family_prefs", ...[...TABLES].reverse()]) db.run(`DELETE FROM ${table}`);
      for (const table of TABLES) {
        for (const row of s[table]) {
          const values = encode(table, row as unknown as Record<string, unknown>);
          const cols = Object.keys(values);
          db.run(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, Object.values(values));
        }
      }
      for (const f of s.files) {
        db.run(
          "INSERT INTO files (id, parent_type, parent_id, name, mime, size_bytes, stored_name, added_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          [f.id, f.parent_type, f.parent_id, f.name, f.mime, f.size_bytes, f.stored_name, f.added_at],
        );
      }
      for (const fam of s.custom_families) {
        db.run("INSERT INTO custom_families (id, name, recurrence_months, created_at) VALUES (?, ?, ?, ?)", [fam.id, fam.name, fam.recurrence_months, fam.created_at]);
      }
      for (const p of s.family_prefs) setFamilyPref(p.family_id, p);
    });
  }

  function isEmpty(): boolean {
    return TABLES.every((table) => !db.get(`SELECT 1 FROM ${table} LIMIT 1`));
  }

  return {
    exportSnapshot,
    importSnapshot,
    isEmpty,
    list,
    get,
    insert,
    update,
    setArchived,
    remove,
    removeMaterial,
    trainingCertificates,
    qualificationTrainings,
    qualificationExpiry,
    saveCertificate,
    familyPrefs,
    customFamilies,
    families,
    setFamilyPref,
    createCustomFamily,
    updateCustomFamily,
    familyUsage,
    deleteCustomFamily,
    familyCertificates,
    familyStats,
    materialRecords,
    listFiles,
    allFiles,
    getFile,
    addFile,
    removeFile,
    setFileCloudPath,
    fileCounts,
    recentFiles,
    recordTitle,
    deadlines,
    attention,
    summary,
  };
}

export type Deadline = { parentType: ParentType; id: string; title: string; expiresOn: string };

export type FamilyStats = {
  initial: number;
  current: number;
  archive: number;
  total: number;
  expired: boolean;
  /** Date de la première formation initiale. */
  initialOn: string | null;
  /** Recyclage en cours le plus récent, même expiré. */
  latest: { trained_on: string; expires_on: string | null } | null;
  /** Certificats de la famille : pour familyExpiry (recyclage en cours, sinon formation initiale). */
  certs: Certificate[];
};

export type AttentionItem = {
  key: string;
  parentType: ParentType;
  id: string;
  title: string;
  detail: string;
  status: ExpiryStatus | null;
  /** Étiquette lorsqu'il n'y a pas de statut de date (justificatif manquant). */
  label?: string;
};

export type RecentFile = { file: StoredFile; title: string };

export type SnapshotFamily = CustomFamily & { created_at: string };

export type Snapshot = { [K in TableName]: Tables[K][] } & {
  files: StoredFile[];
  custom_families: SnapshotFamily[];
  family_prefs: FamilyPref[];
};

export type Repo = ReturnType<typeof createRepo>;
