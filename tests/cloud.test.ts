import { describe, expect, it } from "vitest";

import type { BackupLabels } from "@/lib/backup/archive";
import { archivedParentIds, cloudPlan, filesToBringBack, filesToCopy, filesToOffload, signature } from "@/lib/cloud/plan";

import { testRepo } from "./helpers/db";

const labels: BackupLabels = {
  summaryName: "AeroFolder - Récapitulatif.pdf",
  rubric: { licences: "Licence", aprs_cards: "Carte APRS", qualifications: "Qualifications", certificates: "Formations", materials: "Expérience", experience_records: "Expérience", other_documents: "Autres documents" },
};

function filledRepo() {
  const { repo } = testRepo();
  const l = repo.insert("licences", { licence_number: "FR.66/12", authority: "DSAC", categories: ["B1.1"], limitations: null, issued_on: null, expires_on: null, notes: null });
  const m = repo.insert("materials", { kind: "aircraft", kind_label: null, designation: "A320", manufacturer: null, variant: null, notes: null });
  const e = repo.insert("experience_records", { material_id: m.id, categories: ["B1"], title: "Visite C", employer: null, started_on: "2024-03-01", ended_on: null, notes: null });
  repo.addFile({ parent_type: "licence", parent_id: l.id, name: "licence.pdf", mime: "application/pdf", size_bytes: 3, stored_name: "f1.pdf" });
  repo.addFile({ parent_type: "licence", parent_id: l.id, name: "licence.pdf", mime: "application/pdf", size_bytes: 4, stored_name: "f2.pdf" });
  repo.addFile({ parent_type: "experience", parent_id: e.id, name: "carnet.jpg", mime: "image/jpeg", size_bytes: 5, stored_name: "f3.jpg" });
  return repo;
}

describe("dossier cloud", () => {
  it("crée toutes les rubriques, même vides, puis un dossier par fiche, parents d'abord", () => {
    const plan = cloudPlan(filledRepo().exportSnapshot(), labels);
    expect(plan.folders).toEqual([
      "Autres documents",
      "Carte APRS",
      "Expérience",
      "Formations",
      "Licence",
      "Qualifications",
      "Expérience/A320",
      "Licence/FR.66-12 - DSAC",
      "Expérience/A320/Visite C (2024-03-01)",
    ]);
  });

  it("range les fichiers comme la sauvegarde ZIP, sans écraser un homonyme", () => {
    const plan = cloudPlan(filledRepo().exportSnapshot(), labels);
    expect(plan.files.map((f) => f.path)).toEqual([
      "Licence/FR.66-12 - DSAC/licence.pdf",
      "Licence/FR.66-12 - DSAC/licence (2).pdf",
      "Expérience/A320/Visite C (2024-03-01)/carnet.jpg",
    ]);
  });

  it("ne recopie que les fichiers nouveaux, modifiés ou disparus du cloud", () => {
    const plan = cloudPlan(filledRepo().exportSnapshot(), labels);
    const [a, b, c] = plan.files;
    const copied = { [a!.path]: signature(a!), [b!.path]: "autre:1", [c!.path]: signature(c!) };
    const inCloud = new Set([a!.path, b!.path]);
    expect(filesToCopy(plan, copied, (p) => inCloud.has(p)).map((f) => f.path)).toEqual([b!.path, c!.path]);
    expect(filesToCopy(plan, {}, () => false)).toHaveLength(3);
  });

  it("envoie aux archives du cloud les fichiers des fiches archivées, et des fiches qui en dépendent", () => {
    const repo = filledRepo();
    const [l] = repo.list("licences");
    const [m] = repo.list("materials");
    repo.setArchived("materials", m!.id, true);
    const [e] = repo.list("experience_records");
    const ids = archivedParentIds(repo.exportSnapshot());
    expect(ids.has(m!.id) && ids.has(e!.id)).toBe(true);
    expect(ids.has(l!.id)).toBe(false);
    expect(filesToOffload(cloudPlan(repo.exportSnapshot(), labels)).map((f) => f.path)).toEqual(["Expérience/A320/Visite C (2024-03-01)/carnet.jpg"]);
  });

  it("un fichier parti dans le cloud garde son chemin, n'est plus recopié, et revient si la fiche est restaurée", () => {
    const repo = filledRepo();
    const [m] = repo.list("materials");
    const carnet = repo.allFiles().find((f) => f.name === "carnet.jpg")!;
    repo.setArchived("materials", m!.id, true);
    repo.setFileCloudPath(carnet.id, "Expérience/A320/ancien/carnet.jpg");
    let plan = cloudPlan(repo.exportSnapshot(), labels);
    expect(plan.files.find((f) => f.id === carnet.id)?.path).toBe("Expérience/A320/ancien/carnet.jpg");
    expect(filesToCopy(plan, {}, () => false).some((f) => f.id === carnet.id)).toBe(false);
    expect(filesToOffload(plan)).toHaveLength(0);
    expect(filesToBringBack(plan)).toHaveLength(0);

    repo.setArchived("materials", m!.id, false);
    plan = cloudPlan(repo.exportSnapshot(), labels);
    expect(filesToBringBack(plan).map((f) => f.id)).toEqual([carnet.id]);
  });

  it("un nouveau fichier n'écrase jamais une archive du cloud au même nom", () => {
    const repo = filledRepo();
    const [l] = repo.list("licences");
    const first = repo.allFiles().find((f) => f.stored_name === "f1.pdf")!;
    repo.setArchived("licences", l!.id, true);
    repo.setFileCloudPath(first.id, "Licence/FR.66-12 - DSAC/licence (2).pdf");
    const paths = cloudPlan(repo.exportSnapshot(), labels).files.map((f) => f.path);
    expect(new Set(paths).size).toBe(paths.length);
  });
});
