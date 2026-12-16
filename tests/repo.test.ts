import { describe, expect, it } from "vitest";

import { migrate, SCHEMA_VERSION } from "@/lib/db/schema";
import type { Certificate, Input } from "@/lib/dossier/model";

import { memoryDb, testRepo } from "./helpers/db";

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

describe("base locale", () => {
  it("applique les migrations une seule fois", () => {
    const db = memoryDb();
    migrate(db);
    migrate(db);
    expect(db.get<{ user_version: number }>("PRAGMA user_version")?.user_version).toBe(SCHEMA_VERSION);
  });

  it("enregistre et relit une licence avec ses catégories", () => {
    const { repo } = testRepo();
    const l = repo.insert("licences", {
      licence_number: "FR.66.1234",
      authority: "DSAC",
      categories: ["B1.1", "B2"],
      limitations: null,
      issued_on: "2020-01-01",
      expires_on: "2030-01-01",
      notes: null,
    });
    expect(repo.get("licences", l.id)?.categories).toEqual(["B1.1", "B2"]);
    const updated = repo.update("licences", l.id, { ...l, categories: ["B1.1"], notes: "ok" });
    expect(updated.categories).toEqual(["B1.1"]);
    expect(updated.updated_at > l.updated_at).toBe(true);
  });

  it("un texte saisi ne peut pas modifier une requête", () => {
    const { repo } = testRepo();
    const evil = "x'); DROP TABLE licences; --";
    const l = repo.insert("licences", { licence_number: evil, authority: evil, categories: [], limitations: null, issued_on: null, expires_on: null, notes: null });
    expect(repo.get("licences", l.id)?.licence_number).toBe(evil);
    expect(repo.list("licences")).toHaveLength(1);
  });

  it("archive les recyclages précédents de la même famille, pas les autres", () => {
    const { repo } = testRepo();
    const old = repo.saveCertificate(null, cert({ trained_on: "2023-01-10", expires_on: "2027-01-01" }), false).certificate;
    const otherFamily = repo.saveCertificate(null, cert({ family_ids: ["ref:sgs"], trained_on: "2023-01-10", expires_on: "2027-01-01" }), false).certificate;
    const initial = repo.saveCertificate(null, cert({ kind: "initial", trained_on: "2020-01-10", expires_on: null }), false).certificate;

    const { certificate, archived } = repo.saveCertificate(null, cert({ trained_on: "2025-01-10" }), true);
    expect(archived).toEqual([old.id]);
    expect(repo.get("certificates", old.id)).toMatchObject({ archive_reason: "replaced" });
    expect(repo.get("certificates", otherFamily.id)?.archived_at).toBeNull();
    expect(repo.get("certificates", initial.id)?.archived_at).toBeNull();
    expect(repo.get("certificates", certificate.id)?.archived_at).toBeNull();
  });

  it("refuse d'archiver une formation initiale", () => {
    const { repo } = testRepo();
    const initial = repo.saveCertificate(null, cert({ kind: "initial", expires_on: null }), false).certificate;
    expect(() => repo.setArchived("certificates", initial.id, true)).toThrow();
  });

  it("protège une famille personnelle utilisée et refuse les doublons de nom", () => {
    const { repo } = testRepo();
    const fam = repo.createCustomFamily({ name: "Moteurs CFM", recurrence_months: 36 });
    expect(() => repo.createCustomFamily({ name: "moteurs cfm", recurrence_months: null })).toThrow();
    repo.saveCertificate(null, cert({ family_ids: [fam.id] }), false);
    expect(() => repo.deleteCustomFamily(fam.id)).toThrow();
  });

  it("enregistre un réglage de famille sans toucher à la référence", () => {
    const { repo } = testRepo();
    repo.setFamilyPref("ref:ewis", { recurrence_overridden: true, recurrence_months: 12 });
    repo.setFamilyPref("ref:ewis", { visible: false });
    expect(repo.familyPrefs()).toEqual([{ family_id: "ref:ewis", visible: false, recurrence_overridden: true, recurrence_months: 12 }]);
  });

  it("rattache des fichiers à une fiche existante et les rend à la suppression", () => {
    const { repo } = testRepo();
    const doc = repo.insert("other_documents", { title: "Passeport", category: "identity", issuer: null, issued_on: null, expires_on: "2031-05-01", notes: null });
    expect(() => repo.addFile({ parent_type: "other_document", parent_id: "absent", name: "a.pdf", mime: "application/pdf", size_bytes: 10, stored_name: "a" })).toThrow();
    repo.addFile({ parent_type: "other_document", parent_id: doc.id, name: "recto.jpg", mime: "image/jpeg", size_bytes: 1000, stored_name: "s1.jpg" });
    expect(repo.fileCounts().get(doc.id)).toBe(1);
    const removed = repo.remove("other_document", doc.id);
    expect(removed.map((f) => f.stored_name)).toEqual(["s1.jpg"]);
    expect(repo.allFiles()).toEqual([]);
    expect(repo.get("other_documents", doc.id)).toBeNull();
  });

  it("une famille masquée redevient visible quand on y enregistre un certificat", () => {
    const { repo } = testRepo();
    repo.setFamilyPref("ref:ewis", { visible: false });
    expect(repo.families().find((f) => f.id === "ref:ewis")?.visible).toBe(false);
    repo.saveCertificate(null, cert(), false);
    expect(repo.families().find((f) => f.id === "ref:ewis")?.visible).toBe(true);
    // Masquée de nouveau à la main : modifier le certificat ne la réaffiche pas.
    repo.setFamilyPref("ref:ewis", { visible: false });
    const c = repo.trainingCertificates()[0]!;
    repo.saveCertificate(c.id, { ...cert(), notes: "modifié" }, false);
    expect(repo.families().find((f) => f.id === "ref:ewis")?.visible).toBe(false);
  });

  it("liste les échéances actives, de la plus proche à la plus lointaine", () => {
    const { repo } = testRepo();
    const today = new Date(2026, 9, 22);
    repo.insert("other_documents", { title: "Passeport", category: "identity", issuer: null, issued_on: null, expires_on: "2031-05-01", notes: null });
    repo.saveCertificate(null, cert({ expires_on: "2026-12-01" }), false);
    repo.saveCertificate(null, cert({ title: "Expiré", trained_on: "2020-01-01", expires_on: "2022-01-01" }), false);
    const q = repo.insert("qualifications", { kind: "aircraft", designation: "A320", manufacturer: null, categories: [], obtained_on: null, expires_on: "2027-01-01", recurrence_months: null, notes: null });
    repo.setArchived("qualifications", q.id, true);
    // Même règle que les qualifications : seul le recyclage en cours le plus récent de la famille fait foi
    // (l'ancien recyclage expiré, plus ancien, n'a plus d'échéance à rappeler).
    expect(repo.deadlines(today).map((d) => d.title)).toEqual(["EWIS - recyclage", "Passeport"]);
  });

  it("archive une licence : elle quitte les échéances et « À traiter », puis se restaure", () => {
    const { repo } = testRepo();
    const l = repo.insert("licences", { licence_number: "FR.66.1", authority: "DSAC", categories: [], limitations: null, issued_on: null, expires_on: "2020-01-01", notes: null });
    expect(repo.attention().some((a) => a.id === l.id)).toBe(true);
    repo.setArchived("licences", l.id, true);
    expect(repo.list("licences", { archived: true }).map((x) => x.id)).toEqual([l.id]);
    expect(repo.list("licences", { archived: false })).toHaveLength(0);
    expect(repo.deadlines().some((d) => d.id === l.id)).toBe(false);
    expect(repo.attention().some((a) => a.id === l.id)).toBe(false);
    repo.setArchived("licences", l.id, false);
    expect(repo.get("licences", l.id)?.archived_at).toBeNull();
  });

  it("suit la carte APRS : échéance, justificatif manquant, archives", () => {
    const { repo } = testRepo();
    const a = repo.insert("aprs_cards", { card_number: "APRS-12", organisation: "Atelier Part-145", categories: ["B1.1"], scope: "A320", issued_on: null, expires_on: "2020-01-01", notes: null });
    expect(repo.deadlines().some((d) => d.parentType === "aprs" && d.id === a.id)).toBe(true);
    expect(repo.attention().filter((x) => x.id === a.id).map((x) => x.key)).toEqual([`aprs-${a.id}`, `aprs-file-${a.id}`]);
    expect(repo.summary().aprs).toBe(1);
    repo.setArchived("aprs_cards", a.id, true);
    expect(repo.attention().some((x) => x.id === a.id)).toBe(false);
    expect(repo.recordTitle("aprs", a.id)).toBe("APRS-12 · Atelier Part-145");
  });
});
