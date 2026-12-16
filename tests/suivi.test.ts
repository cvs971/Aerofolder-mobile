import { expiryStatus } from "@/lib/dossier/status";
import { describe, expect, it } from "vitest";

import { buildBackup, parseBackup, type BackupLabels } from "@/lib/backup/archive";
import { createRepo } from "@/lib/db/repo";
import { migrate, MIGRATIONS, SCHEMA_VERSION } from "@/lib/db/schema";
import { categoryLabel, simplifyLicenceCategories } from "@/lib/dossier/categories";
import type { Certificate, Input } from "@/lib/dossier/model";
import { attachmentsFor, sendableRecords } from "@/lib/send/plan";

import { memoryDb, testRepo } from "./helpers/db";

const today = new Date(2026, 9, 23);

const cert = (o: Partial<Input<Certificate>> = {}): Input<Certificate> => ({
  title: "EWIS - recyclage",
  provider: null,
  kind: "recurrent",
  trained_on: "2025-01-10",
  expires_on: "2027-01-10",
  certificate_number: null,
  level_label: null,
  notes: null,
  family_ids: ["ref:ewis"],
  qualification_id: null,
  ...o,
});

const qualif = (designation = "ATR 72", o: Record<string, unknown> = {}) => ({
  kind: "aircraft" as const,
  designation,
  manufacturer: null,
  categories: ["B1.1" as const, "B2" as const],
  obtained_on: "2020-03-01",
  expires_on: null,
  recurrence_months: 24,
  notes: null,
  ...o,
});

describe("migration vers le suivi par matériel", () => {
  it("convertit l'ancienne expérience sans perdre de fiche ni de fichier", () => {
    const db = memoryDb();
    db.exec(MIGRATIONS[0]!);
    db.exec("PRAGMA user_version = 1");
    const old = (id: string, designation: string, title: string, archived: string | null = null) =>
      db.run(
        "INSERT INTO experiences (id, material_kind, material_kind_label, designation, manufacturer, variant, categories, title, employer, started_on, ended_on, notes, archived_at, created_at, updated_at) VALUES (?, 'aircraft', NULL, ?, 'Airbus', NULL, '[\"B1\"]', ?, NULL, '2020-01-01', NULL, NULL, ?, '2026-01-01', '2026-01-01')",
        [id, designation, title, archived],
      );
    old("e1", "A320", "Ligne");
    old("e2", "a320", "Visites C");
    old("e3", "ATR 72", "Hangar", "2026-02-01");
    db.run("INSERT INTO files (id, parent_type, parent_id, name, mime, size_bytes, stored_name, added_at) VALUES ('f1', 'experience', 'e2', 'att.pdf', 'application/pdf', 10, 'x.pdf', '2026-01-01')");

    migrate(db);
    const repo = createRepo(db, { newId: () => "n", now: () => "2026-10-23T00:00:00Z" });
    expect(db.get<{ user_version: number }>("PRAGMA user_version")?.user_version).toBe(SCHEMA_VERSION);
    const materials = repo.list("materials");
    expect(materials.map((m) => m.designation).sort()).toEqual(["A320", "ATR 72"]);
    const a320 = materials.find((m) => m.designation === "A320")!;
    expect(repo.materialRecords(a320.id).map((r) => r.id).sort()).toEqual(["e1", "e2"]);
    // Un matériel n'est archivé que si tous ses anciens enregistrements l'étaient.
    expect(a320.archived_at).toBeNull();
    expect(materials.find((m) => m.designation === "ATR 72")!.archived_at).toBe("2026-02-01");
    expect(repo.listFiles("experience", "e2").map((f) => f.name)).toEqual(["att.pdf"]);
  });
});

describe("qualifications et recyclages", () => {
  it("prend l'échéance du recyclage actuel et archive le précédent de la même qualification", () => {
    const { repo } = testRepo();
    const q = repo.insert("qualifications", qualif("ATR 72", { expires_on: "2022-01-01" }));
    const other = repo.insert("qualifications", qualif("A320"));
    const first = repo.saveCertificate(null, cert({ family_ids: [], qualification_id: q.id, trained_on: "2023-01-01", expires_on: "2028-01-01" }), false).certificate;
    const elsewhere = repo.saveCertificate(null, cert({ family_ids: [], qualification_id: other.id, trained_on: "2023-01-01", expires_on: "2027-01-01" }), false).certificate;
    const { archived } = repo.saveCertificate(null, cert({ family_ids: [], qualification_id: q.id, trained_on: "2025-01-01", expires_on: "2027-01-01" }), true);

    expect(archived).toEqual([first.id]);
    expect(repo.get("certificates", elsewhere.id)?.archived_at).toBeNull();
    expect(repo.qualificationExpiry(repo.get("qualifications", q.id)!)).toBe("2027-01-01"); // recyclage le plus récent non archivé
    // Les recyclages de qualification ne comptent pas dans les Formations.
    expect(repo.trainingCertificates()).toEqual([]);
    expect(repo.familyStats().size).toBe(0);
  });

  it("refuse de déplacer un recyclage vers une autre qualification", () => {
    const { repo } = testRepo();
    const q = repo.insert("qualifications", qualif());
    const other = repo.insert("qualifications", qualif("A320"));
    const c = repo.saveCertificate(null, cert({ family_ids: [], qualification_id: q.id }), false).certificate;
    expect(() => repo.saveCertificate(c.id, cert({ family_ids: [], qualification_id: other.id }), false)).toThrow();
  });

  it("supprime une qualification avec ses recyclages et leurs fichiers", () => {
    const { repo } = testRepo();
    const q = repo.insert("qualifications", qualif());
    const c = repo.saveCertificate(null, cert({ family_ids: [], qualification_id: q.id }), false).certificate;
    repo.addFile({ parent_type: "certificate", parent_id: c.id, name: "r.pdf", mime: "application/pdf", size_bytes: 1, stored_name: "r.pdf" });
    repo.addFile({ parent_type: "qualification", parent_id: q.id, name: "q.pdf", mime: "application/pdf", size_bytes: 1, stored_name: "q.pdf" });
    expect(repo.remove("qualification", q.id).map((f) => f.stored_name).sort()).toEqual(["q.pdf", "r.pdf"]);
    expect(repo.list("certificates")).toEqual([]);
  });
});

describe("à traiter, comme la version web", () => {
  it("signale licence, qualification et dernier recyclage de chaque famille affichée", () => {
    const { repo } = testRepo();
    repo.insert("licences", { licence_number: "FR.66.1", authority: "DSAC", categories: [], limitations: null, issued_on: null, expires_on: "2026-12-01", notes: null });
    repo.insert("qualifications", qualif("ATR 72", { expires_on: "2026-10-01" }));
    repo.saveCertificate(null, cert({ trained_on: "2021-01-01", expires_on: "2023-01-01" }), false); // ancien recyclage expiré : ignoré
    repo.saveCertificate(null, cert({ trained_on: "2024-12-01", expires_on: "2026-11-15" }), false); // dernier recyclage
    repo.saveCertificate(null, cert({ family_ids: ["ref:sgs"], trained_on: "2025-01-01", expires_on: "2026-11-01" }), false);
    repo.setFamilyPref("ref:sgs", { visible: false }); // famille masquée : pas d'alerte

    const items = repo.attention(today);
    expect(items.map((a) => [a.title, a.status?.key ?? a.label])).toEqual([
      ["ATR 72", "expired"],
      ["EWIS - recyclage", "urgent"],
      ["FR.66.1", "renew"],
      ["FR.66.1", "Justificatif manquant"],
    ]);
  });

  it("compte initiales, recyclages actuels et archives par famille", () => {
    const { repo } = testRepo();
    repo.saveCertificate(null, cert({ kind: "initial", trained_on: "2018-01-01", expires_on: null }), false);
    repo.saveCertificate(null, cert({ trained_on: "2022-01-01", expires_on: "2024-01-01" }), false);
    // Nouveau recyclage : le précédent (expiré) passe aux archives ; l'initiale et le dernier restent affichés.
    repo.saveCertificate(null, cert({ trained_on: "2024-06-01", expires_on: "2026-06-01" }), true);
    expect(repo.familyStats(today).get("ref:ewis")).toMatchObject({
      initial: 1, current: 1, archive: 1, total: 3, expired: expiryStatus("2026-06-01", today).key === "expired",
      initialOn: "2018-01-01", latest: { trained_on: "2024-06-01", expires_on: "2026-06-01" },
    });
  });
});

describe("expérience par matériel", () => {
  it("supprime un matériel avec ses justificatifs et leurs fichiers", () => {
    const { repo } = testRepo();
    const m = repo.insert("materials", { kind: "aircraft", kind_label: null, designation: "A320", manufacturer: null, variant: null, notes: null });
    const r = repo.insert("experience_records", { material_id: m.id, categories: ["B1", "B2"], title: "Ligne", employer: null, started_on: null, ended_on: null, notes: null });
    repo.addFile({ parent_type: "experience", parent_id: r.id, name: "a.pdf", mime: "application/pdf", size_bytes: 1, stored_name: "a.pdf" });
    expect(repo.removeMaterial(m.id).map((f) => f.stored_name)).toEqual(["a.pdf"]);
    expect(repo.list("experience_records")).toEqual([]);
  });

  it("affiche les catégories comme la version web", () => {
    expect(categoryLabel(["B2", "B1"])).toBe("B1/B2");
    expect(simplifyLicenceCategories(["B1.1", "B2"])).toBe("B1/B2");
  });
});

describe("sauvegarde et envoi avec la nouvelle organisation", () => {
  const labels: BackupLabels = {
    summaryName: "Récapitulatif.pdf",
    rubric: { licences: "Licence", aprs_cards: "Carte APRS", qualifications: "Qualifications", certificates: "Formations", materials: "Expérience", experience_records: "Expérience", other_documents: "Autres" },
  };

  it("range recyclages et justificatifs sous leur qualification ou leur matériel, et restaure tout", () => {
    const { repo } = testRepo();
    const q = repo.insert("qualifications", qualif());
    const c = repo.saveCertificate(null, cert({ family_ids: [], qualification_id: q.id }), false).certificate;
    const m = repo.insert("materials", { kind: "engine", kind_label: null, designation: "CFM56", manufacturer: null, variant: "-5B", notes: null });
    const r = repo.insert("experience_records", { material_id: m.id, categories: ["B1"], title: "Atelier", employer: null, started_on: "2021-05-01", ended_on: null, notes: null });
    repo.addFile({ parent_type: "certificate", parent_id: c.id, name: "rec.pdf", mime: "application/pdf", size_bytes: 1, stored_name: "a.pdf" });
    repo.addFile({ parent_type: "experience", parent_id: r.id, name: "att.pdf", mime: "application/pdf", size_bytes: 1, stored_name: "b.pdf" });

    const { zip } = buildBackup({ snapshot: repo.exportSnapshot(), readFile: () => new Uint8Array([1]), summaryPdf: null, labels, schemaVersion: SCHEMA_VERSION, appVersion: "1", now: "2026-10-23T00:00:00Z" });
    const parsed = parseBackup(zip, SCHEMA_VERSION);
    const { repo: target } = testRepo();
    target.importSnapshot(parsed.snapshot);
    expect(target.exportSnapshot()).toEqual(repo.exportSnapshot());

    const records = sendableRecords(repo.exportSnapshot());
    expect(records.map((x) => x.title)).toEqual(["ATR 72 - EWIS - recyclage (2025-01-10)", "CFM56 - Atelier (2021-05-01)"]);
    expect(attachmentsFor(records, new Set(repo.allFiles().map((f) => f.id))).map((a) => a.name)).toEqual([
      "ATR 72 - EWIS - recyclage (2025-01-10) - rec.pdf",
      "CFM56 - Atelier (2021-05-01) - att.pdf",
    ]);
  });
});
