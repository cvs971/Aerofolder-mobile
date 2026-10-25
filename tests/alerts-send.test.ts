import { describe, expect, it } from "vitest";

import { MAX_SCHEDULED, parseSettings, planReminders } from "@/lib/alerts/plan";
import type { Deadline } from "@/lib/db/repo";
import { makeT } from "@/lib/i18n/translate";
import { attachmentsFor, mailBody, sendableRecords, totalBytes } from "@/lib/send/plan";

import { testRepo } from "./helpers/db";

const now = new Date(2026, 9, 23, 10, 0); // 23 octobre 2026, 10 h
const deadline = (expiresOn: string, id = "a"): Deadline => ({ parentType: "certificate", id, title: "EWIS", expiresOn });

describe("rappels", () => {
  it("ne programme rien tant que les rappels ne sont pas activés", () => {
    expect(planReminders([deadline("2027-01-01")], { enabled: false, offsets: [30], hour: 9, discreet: false }, now)).toEqual([]);
  });

  it("programme chaque délai à l'heure choisie, seulement dans le futur", () => {
    const plan = planReminders([deadline("2026-11-30")], { enabled: true, offsets: [90, 30, 7, 0], hour: 9, discreet: false }, now);
    expect(plan.map((p) => [p.daysLeft, p.date.getDate(), p.date.getMonth(), p.date.getHours()])).toEqual([
      [30, 31, 9, 9],
      [7, 23, 10, 9],
      [0, 30, 10, 9],
    ]);
  });

  it("ignore un rappel déjà passé dans la journée et une échéance dépassée", () => {
    const plan = planReminders([deadline("2026-10-23", "today"), deadline("2026-10-01", "past")], { enabled: true, offsets: [0], hour: 9, discreet: false }, now);
    expect(plan).toEqual([]);
  });

  it("garde les rappels les plus proches dans la limite d'iOS", () => {
    const many = Array.from({ length: 40 }, (_, i) => deadline(`2027-0${(i % 9) + 1}-1${i % 10}`, `d${i}`));
    const plan = planReminders(many, { enabled: true, offsets: [30, 7, 0], hour: 9, discreet: false }, now);
    expect(plan).toHaveLength(MAX_SCHEDULED);
    expect(plan.every((p, i) => i === 0 || plan[i - 1]!.date <= p.date)).toBe(true);
  });

  it("lit des réglages abîmés sans planter", () => {
    expect(parseSettings("{oops")).toMatchObject({ enabled: false });
    expect(parseSettings(JSON.stringify({ enabled: true, offsets: [30, 5, 30], hour: 42 }))).toEqual({ enabled: true, offsets: [30], hour: 9, discreet: false });
    expect(parseSettings(JSON.stringify({ discreet: true })).discreet).toBe(true);
  });
});

describe("envoi", () => {
  it("joint les fichiers choisis sous un nom lisible, sans doublon", () => {
    const { repo } = testRepo();
    const doc = repo.insert("other_documents", { title: "Passeport", category: "identity", issuer: null, issued_on: null, expires_on: null, notes: null });
    const a = repo.addFile({ parent_type: "other_document", parent_id: doc.id, name: "scan.jpg", mime: "image/jpeg", size_bytes: 1000, stored_name: "s1.jpg" });
    const b = repo.addFile({ parent_type: "other_document", parent_id: doc.id, name: "scan.jpg", mime: "image/jpeg", size_bytes: 2000, stored_name: "s2.jpg" });
    repo.insert("other_documents", { title: "Sans fichier", category: "cv", issuer: null, issued_on: null, expires_on: null, notes: null });

    const records = sendableRecords(repo.exportSnapshot());
    expect(records.map((r) => r.title)).toEqual(["Passeport"]);
    const attachments = attachmentsFor(records, new Set([a.id, b.id, "inconnu"]));
    expect(attachments.map((x) => x.name)).toEqual(["Passeport - scan.jpg", "Passeport - scan (2).jpg"]);
    expect(totalBytes(attachments)).toBe(3000);
    expect(mailBody(attachments, makeT("fr"))).toContain("- Passeport");
  });
});
