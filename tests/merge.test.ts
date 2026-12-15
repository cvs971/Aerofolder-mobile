import { describe, expect, it } from "vitest";

import { mergeSnapshots, sameSnapshot } from "@/lib/cloud/merge";
import { createRepo } from "@/lib/db/repo";
import { migrate } from "@/lib/db/schema";

import { memoryDb } from "./helpers/db";

/** Un appareil : sa propre base, ses identifiants, son horloge. */
function device(prefix: string, start: string) {
  const db = memoryDb();
  migrate(db);
  let n = 0;
  let t = Date.parse(start);
  return createRepo(db, { newId: () => `${prefix}-${++n}`, now: () => new Date((t += 1000)).toISOString() });
}

const licence = (num: string) => ({ licence_number: num, authority: "DSAC", categories: ["B1.1" as const], limitations: null, issued_on: null, expires_on: "2030-01-01", notes: null });
const doc = (title: string) => ({ title, category: "other" as const, issuer: null, issued_on: null, expires_on: null, notes: null });

/** Synchronise un appareil avec le « cloud » ; renvoie le nouvel état commun. */
function sync(repo: ReturnType<typeof device>, base: ReturnType<typeof repo.exportSnapshot> | null, cloud: { s: ReturnType<typeof repo.exportSnapshot> | null }) {
  const local = repo.exportSnapshot();
  const merged = cloud.s ? mergeSnapshots(base, local, cloud.s) : local;
  repo.importSnapshot(merged);
  cloud.s = merged;
  return merged;
}

describe("synchronisation entre appareils", () => {
  it("un appareil neuf reçoit tout le dossier, et les ajouts des deux côtés se rejoignent", () => {
    const pc = device("pc", "2026-12-01T10:00:00.000Z");
    const phone = device("ph", "2026-12-01T11:00:00.000Z");
    const cloud = { s: null as ReturnType<typeof pc.exportSnapshot> | null };
    const l = pc.insert("licences", licence("FR.66.1"));
    pc.addFile({ parent_type: "licence", parent_id: l.id, name: "licence.pdf", mime: "application/pdf", size_bytes: 3, stored_name: "pc-a.pdf" });
    let pcBase = sync(pc, null, cloud);
    let phBase = sync(phone, null, cloud);
    expect(phone.list("licences").map((x) => x.licence_number)).toEqual(["FR.66.1"]);
    expect(phone.allFiles().map((f) => f.stored_name)).toEqual(["pc-a.pdf"]);

    phone.insert("other_documents", doc("Passeport"));
    pc.insert("other_documents", doc("Visite médicale"));
    phBase = sync(phone, phBase, cloud);
    pcBase = sync(pc, pcBase, cloud);
    phBase = sync(phone, phBase, cloud);
    expect(pc.list("other_documents").map((d) => d.title).sort()).toEqual(["Passeport", "Visite médicale"]);
    expect(sameSnapshot(pc.exportSnapshot(), phone.exportSnapshot())).toBe(true);
    void pcBase;
  });

  it("une suppression faite sur un appareil est reprise par l'autre ; la modification la plus récente l'emporte", () => {
    const pc = device("pc", "2026-12-01T10:00:00.000Z");
    const phone = device("ph", "2026-12-01T12:00:00.000Z");
    const cloud = { s: null as ReturnType<typeof pc.exportSnapshot> | null };
    const a = pc.insert("other_documents", doc("A"));
    const b = pc.insert("other_documents", doc("B"));
    let pcBase = sync(pc, null, cloud);
    let phBase = sync(phone, null, cloud);

    pc.remove("other_document", a.id);
    pc.update("other_documents", b.id, doc("B (PC)"));
    phone.update("other_documents", b.id, doc("B (iPhone)")); // horloge de l'iPhone plus tard
    pcBase = sync(pc, pcBase, cloud);
    phBase = sync(phone, phBase, cloud);
    pcBase = sync(pc, pcBase, cloud);
    expect(phone.list("other_documents").map((d) => d.title)).toEqual(["B (iPhone)"]);
    expect(pc.list("other_documents").map((d) => d.title)).toEqual(["B (iPhone)"]);
    void pcBase;
    void phBase;
  });

  it("une fiche supprimée d'un côté mais complétée de l'autre est gardée avec son nouveau fichier", () => {
    const pc = device("pc", "2026-12-01T10:00:00.000Z");
    const phone = device("ph", "2026-12-01T12:00:00.000Z");
    const cloud = { s: null as ReturnType<typeof pc.exportSnapshot> | null };
    const a = pc.insert("other_documents", doc("A"));
    const pcBase = sync(pc, null, cloud);
    const phBase = sync(phone, null, cloud);
    pc.remove("other_document", a.id);
    phone.addFile({ parent_type: "other_document", parent_id: a.id, name: "scan.jpg", mime: "image/jpeg", size_bytes: 3, stored_name: "ph-scan.jpg" });
    sync(pc, pcBase, cloud);
    sync(phone, phBase, cloud);
    expect(phone.list("other_documents").map((d) => d.title)).toEqual(["A"]);
    expect(phone.allFiles().map((f) => f.stored_name)).toEqual(["ph-scan.jpg"]);
  });

  it("sans état commun fiable, rien n'est supprimé ; deux familles du même nom sont distinguées", () => {
    const pc = device("pc", "2026-12-01T10:00:00.000Z");
    const phone = device("ph", "2026-12-01T12:00:00.000Z");
    pc.insert("other_documents", doc("PC"));
    pc.createCustomFamily({ name: "Moteurs", recurrence_months: 24 });
    phone.insert("other_documents", doc("iPhone"));
    phone.createCustomFamily({ name: "moteurs", recurrence_months: null });
    const merged = mergeSnapshots(null, pc.exportSnapshot(), phone.exportSnapshot());
    pc.importSnapshot(merged);
    expect(pc.list("other_documents").map((d) => d.title).sort()).toEqual(["PC", "iPhone"]);
    expect(pc.customFamilies().map((f) => f.name).sort()).toEqual(["Moteurs", "moteurs (2)"]);
  });
});
