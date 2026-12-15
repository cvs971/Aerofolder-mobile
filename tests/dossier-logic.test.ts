import { describe, expect, it } from "vitest";

import { addMonths, isIsoDate } from "@/lib/dossier/dates";
import { computeExpiry, effectiveFamilies, expiryRule, linkedSuggestions, suggestTitle } from "@/lib/dossier/families";
import { certificateGroup, expiryStatus } from "@/lib/dossier/status";
import { certificateSchema, licenceSchema, materialSchema, validate } from "@/lib/dossier/validation";

const today = new Date(2026, 9, 22);

describe("dates et statuts", () => {
  it("ramène au dernier jour du mois", () => {
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2025-08-31", 24)).toBe("2027-08-31");
  });

  it("refuse une date impossible", () => {
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-02-28")).toBe(true);
  });

  it("ne déclare jamais valide un document sans échéance", () => {
    expect(expiryStatus(null, today).key).toBe("none");
    expect(expiryStatus("2026-10-21", today).key).toBe("expired");
    expect(expiryStatus("2026-10-22", today).key).toBe("urgent");
    expect(expiryStatus("2027-01-10", today).key).toBe("renew");
    expect(expiryStatus("2028-01-01", today).key).toBe("valid");
  });

  it("classe une formation initiale à part ; un recyclage expiré reste actuel tant qu'il n'est pas remplacé", () => {
    expect(certificateGroup({ kind: "initial", archived_at: null })).toBe("initial");
    expect(certificateGroup({ kind: "recurrent", archived_at: null })).toBe("current");
    expect(certificateGroup({ kind: "recurrent", archived_at: "2026-01-01T00:00:00Z" })).toBe("archive");
  });
});

describe("familles", () => {
  const families = effectiveFamilies([{ family_id: "ref:ewis", visible: true, recurrence_overridden: true, recurrence_months: 12 }], [
    { id: "c1", name: "Moteurs", recurrence_months: null },
  ]);
  const byId = (id: string) => families.find((f) => f.id === id)!;

  it("applique le réglage personnel sans modifier la référence", () => {
    expect(byId("ref:ewis")).toMatchObject({ recurrenceMonths: 12, source: "personal" });
    expect(byId("ref:ewis").reference?.recurrenceMonths).toBe(24);
    expect(byId("ref:sgs")).toMatchObject({ recurrenceMonths: 24, source: "reference" });
  });

  it("ne choisit jamais silencieusement entre deux périodicités", () => {
    expect(expiryRule([byId("ref:ewis"), byId("ref:sgs")], "recurrent").status).toBe("conflict");
    expect(expiryRule([byId("ref:sgs"), byId("ref:human_factors")], "recurrent")).toMatchObject({ status: "single", months: 24, source: "reference" });
    expect(expiryRule([byId("ref:sgs")], "initial").status).toBe("none");
    expect(expiryRule([byId("c1")], "recurrent").status).toBe("none");
  });

  it("propose l'échéance et l'intitulé", () => {
    expect(computeExpiry("2025-03-15", 24)).toBe("2027-03-15");
    expect(computeExpiry("", 24)).toBeNull();
    expect(suggestTitle(["EWIS"], "recurrent", (t) => t)).toBe("EWIS - recyclage");
  });

  it("propose la famille liée sans la cocher", () => {
    expect(linkedSuggestions(families, ["ref:fuel_tank_safety"]).map((f) => f.id)).toEqual(["ref:cdccl"]);
  });
});

describe("validation", () => {
  it("exige les champs obligatoires et nettoie les champs vides", () => {
    const bad = validate(licenceSchema, { licence_number: "  ", authority: "DSAC" });
    expect(bad).toEqual({ ok: false, errors: { licence_number: "Ce champ est obligatoire." } });
    const good = validate(licenceSchema, { licence_number: " FR.66 ", authority: "DSAC", notes: "", categories: ["B1.1"] });
    expect(good).toMatchObject({ ok: true, data: { licence_number: "FR.66", notes: null, issued_on: null } });
  });

  it("refuse une échéance antérieure à la formation", () => {
    const r = validate(certificateSchema, { family_ids: ["ref:ewis"], kind: "recurrent", title: "x", trained_on: "2025-01-10", expires_on: "2024-01-01" });
    expect(r).toEqual({ ok: false, errors: { expires_on: "L'échéance doit suivre la date de formation." } });
  });

  it("exige le libellé d'un matériel « Autre » et l'efface sinon", () => {
    const base = { designation: "Banc" };
    expect(validate(materialSchema, { ...base, kind: "other" })).toMatchObject({ ok: false, errors: { kind_label: "Précisez le type de matériel." } });
    expect(validate(materialSchema, { ...base, kind: "engine", kind_label: "x" })).toMatchObject({ ok: true, data: { kind_label: null } });
  });
});
