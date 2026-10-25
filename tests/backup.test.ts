import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { BackupError, buildBackup, MANIFEST_NAME, parseBackup, type BackupLabels } from "@/lib/backup/archive";
import { safeFileName, safeSegment } from "@/lib/backup/format";
import { buildSummary } from "@/lib/backup/summary";
import { renderSummaryPdf } from "@/lib/backup/summary-pdf";
import { SCHEMA_VERSION } from "@/lib/db/schema";
import { makeFormat } from "@/lib/i18n/format";
import { makeT } from "@/lib/i18n/translate";

import { testRepo } from "./helpers/db";

const labels: BackupLabels = {
  summaryName: "AeroFolder - Récapitulatif.pdf",
  rubric: { licences: "Licence", aprs_cards: "Carte APRS", qualifications: "Qualifications", certificates: "Formations", materials: "Expérience", experience_records: "Expérience", other_documents: "Autres documents" },
};

function filledRepo() {
  const { repo } = testRepo();
  const l = repo.insert("licences", { licence_number: "FR.66/12", authority: "DSAC", categories: ["B1.1"], limitations: null, issued_on: null, expires_on: "2030-01-01", notes: null });
  const fam = repo.createCustomFamily({ name: "Moteurs", recurrence_months: 36 });
  repo.setFamilyPref("ref:ewis", { visible: false });
  const c = repo.saveCertificate(
    null,
    { title: "EWIS - recyclage", provider: null, kind: "recurrent", trained_on: "2025-01-10", expires_on: "2027-01-10", certificate_number: null, level_label: null, notes: null, family_ids: ["ref:ewis", fam.id], qualification_id: null },
    false,
  ).certificate;
  repo.setArchived("certificates", c.id, true);
  repo.addFile({ parent_type: "licence", parent_id: l.id, name: "licence.pdf", mime: "application/pdf", size_bytes: 3, stored_name: "f1.pdf" });
  repo.addFile({ parent_type: "licence", parent_id: l.id, name: "licence.pdf", mime: "application/pdf", size_bytes: 3, stored_name: "f2.pdf" });
  repo.addFile({ parent_type: "certificate", parent_id: c.id, name: "ewis.jpg", mime: "image/jpeg", size_bytes: 3, stored_name: "f3.jpg" });
  return repo;
}

const disk: Record<string, Uint8Array> = { "f1.pdf": new Uint8Array([1, 2, 3]), "f2.pdf": new Uint8Array([4, 5, 6]), "f3.jpg": new Uint8Array([7, 8, 9]) };

function backupOf(repo: ReturnType<typeof filledRepo>, readFile: (n: string) => Uint8Array | null = (n) => disk[n] ?? null) {
  return buildBackup({ snapshot: repo.exportSnapshot(), readFile, summaryPdf: new Uint8Array([37]), labels, schemaVersion: SCHEMA_VERSION, appVersion: "1.0.0", now: "2026-10-23T10:00:00.000Z" });
}

describe("sauvegarde", () => {
  it("range les fichiers sous leur vrai nom, sans doublon, avec le récapitulatif", () => {
    const { zip } = backupOf(filledRepo());
    const names = Object.keys(unzipSync(zip)).sort();
    expect(names).toEqual([
      "AeroFolder - Récapitulatif.pdf",
      "Formations/EWIS - recyclage (2025-01-10)/ewis.jpg",
      "Licence/FR.66-12 - DSAC/licence (2).pdf",
      "Licence/FR.66-12 - DSAC/licence.pdf",
      MANIFEST_NAME,
    ]);
  });

  it("restaure à l'identique dans un téléphone vide", () => {
    const source = filledRepo();
    const parsed = parseBackup(backupOf(source).zip, SCHEMA_VERSION);
    const { repo: target } = testRepo("2027-01-01T00:00:00.000Z");
    target.insert("other_documents", { title: "À remplacer", category: "cv", issuer: null, issued_on: null, expires_on: null, notes: null });
    target.importSnapshot(parsed.snapshot);
    expect(target.exportSnapshot()).toEqual(source.exportSnapshot());
    expect([...parsed.files.keys()].sort()).toEqual(["f1.pdf", "f2.pdf", "f3.jpg"]);
  });

  it("signale un fichier absent du téléphone au lieu de l'inventer", () => {
    const { zip, missing } = backupOf(filledRepo(), (n) => (n === "f3.jpg" ? null : disk[n]!));
    expect(missing.map((f) => f.name)).toEqual(["ewis.jpg"]);
    expect(parseBackup(zip, SCHEMA_VERSION).snapshot.files).toHaveLength(2);
  });

  it("refuse une sauvegarde d'une version plus récente", () => {
    expect(() => parseBackup(backupOf(filledRepo()).zip, SCHEMA_VERSION - 1)).toThrow(BackupError);
  });

  const tamper = (edit: (m: Record<string, any>) => void, extra: Record<string, Uint8Array> = {}) => {
    const entries = unzipSync(backupOf(filledRepo()).zip);
    const m = JSON.parse(strFromU8(entries[MANIFEST_NAME]!));
    edit(m);
    return zipSync({ ...entries, ...extra, [MANIFEST_NAME]: strToU8(JSON.stringify(m)) });
  };

  it("restaure une sauvegarde du schéma 2, faite avant l'archivage des licences et la carte APRS", () => {
    const zip = tamper((m) => {
      m.schema_version = 2;
      for (const l of m.data.licences) delete l.archived_at;
      delete m.data.aprs_cards;
    });
    const parsed = parseBackup(zip, SCHEMA_VERSION);
    expect(parsed.snapshot.licences.every((l) => l.archived_at === null)).toBe(true);
    expect(parsed.snapshot.aprs_cards).toEqual([]);
    expect(() => parseBackup(tamper((m) => (m.schema_version = 1)), SCHEMA_VERSION)).toThrow(BackupError);
  });

  it("refuse un ZIP qui se décompresserait au-delà de la limite, sans le décompresser", () => {
    const bomb = zipSync({ "aerofolder-donnees.json": new Uint8Array(2_000_000) }, { level: 9 });
    expect(bomb.byteLength).toBeLessThan(10_000);
    expect(() => parseBackup(bomb, SCHEMA_VERSION, 1_000_000)).toThrow("Sauvegarde trop volumineuse pour être restaurée sur ce téléphone.");
    expect(() => parseBackup(backupOf(filledRepo()).zip, SCHEMA_VERSION, 1_000_000)).not.toThrow();
  });

  it("refuse un nom de fichier interne qui sortirait du dossier de l'app", () => {
    const zip = tamper((m) => (m.data.files[0].stored_name = "../../aerofolder.db"));
    expect(() => parseBackup(zip, SCHEMA_VERSION)).toThrow(BackupError);
  });

  it("refuse un fichier abîmé, une fiche invalide ou un ZIP étranger", () => {
    expect(() => parseBackup(tamper((m) => (m.data.files[0].size_bytes = 99)), SCHEMA_VERSION)).toThrow(BackupError);
    expect(() => parseBackup(tamper((m) => (m.data.licences[0].licence_number = "")), SCHEMA_VERSION)).toThrow(BackupError);
    expect(() => parseBackup(tamper((m) => (m.data.certificates[0].kind = "initial")), SCHEMA_VERSION)).toThrow(BackupError);
    expect(() => parseBackup(zipSync({ "photo.jpg": new Uint8Array([1]) }), SCHEMA_VERSION)).toThrow("Ce ZIP n'est pas une sauvegarde AeroFolder.");
    expect(() => parseBackup(new Uint8Array([1, 2, 3]), SCHEMA_VERSION)).toThrow(BackupError);
  });

  it("rend des noms valables sur tous les systèmes", () => {
    expect(safeSegment("../CON", "x")).toBe("-CON");
    expect(safeSegment("aux", "x")).toBe("aux_");
    expect(safeFileName("a/b:c?.pdf", "x")).toBe("a-b-c-.pdf");
  });

  it("produit un récapitulatif PDF lisible", async () => {
    const repo = filledRepo();
    const t = makeT("fr");
    const sections = buildSummary(repo.exportSnapshot(), labels, t, makeFormat("fr", t));
    expect(sections.map((s) => s.items.length)).toEqual([1, 0, 0, 1, 0, 0]);
    expect(sections[0]!.items[0]).toMatchObject({ folder: "Licence/FR.66-12 - DSAC", fileCount: 2 });
    const pdf = await renderSummaryPdf({ owner: "Dossier", generatedOn: "23 octobre 2026", sections }, t);
    expect(strFromU8(pdf.slice(0, 5))).toBe("%PDF-");
  });
});
