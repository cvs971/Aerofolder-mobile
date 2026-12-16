import { describe, expect, it } from "vitest";

import { familyExpiry, qualificationExpiryOf } from "@/lib/dossier/families";

const q = (o: Partial<{ expires_on: string | null; obtained_on: string | null; recurrence_months: number | null }> = {}) => ({
  expires_on: null,
  obtained_on: null,
  recurrence_months: null,
  ...o,
});

describe("qualificationExpiryOf", () => {
  it("sans recyclage : échéance saisie sur la qualification initiale", () => {
    expect(qualificationExpiryOf(q({ expires_on: "2027-01-31", obtained_on: "2025-01-31", recurrence_months: 24 }), null)).toBe("2027-01-31");
  });
  it("sans recyclage ni échéance : date d'obtention + périodicité", () => {
    expect(qualificationExpiryOf(q({ obtained_on: "2025-01-31", recurrence_months: 25 }), null)).toBe("2027-02-28");
  });
  it("avec recyclage : son échéance fait foi, même plus courte que celle de l'initiale", () => {
    expect(qualificationExpiryOf(q({ expires_on: "2030-01-01" }), { expires_on: "2026-06-01", trained_on: "2024-06-01" })).toBe("2026-06-01");
  });
  it("avec recyclage sans échéance : date du recyclage + périodicité", () => {
    expect(qualificationExpiryOf(q({ obtained_on: "2020-01-01", recurrence_months: 24 }), { expires_on: null, trained_on: "2025-03-15" })).toBe("2027-03-15");
  });
  it("sans date ni périodicité : aucune échéance", () => {
    expect(qualificationExpiryOf(q({ obtained_on: "2025-01-01" }), null)).toBeNull();
    expect(qualificationExpiryOf(q({ recurrence_months: 12 }), null)).toBeNull();
  });
});

describe("familyExpiry (formations, même règle que les qualifications)", () => {
  const c = (kind: "initial" | "recurrent", trained_on: string, expires_on: string | null = null, archived_at: string | null = null) => ({ kind, trained_on, expires_on, archived_at });
  it("sans recyclage : la formation initiale, échéance saisie sinon calculée", () => {
    expect(familyExpiry([c("initial", "2024-01-31", "2026-05-01")], 24)).toMatchObject({ source: "initial", expiresOn: "2026-05-01" });
    expect(familyExpiry([c("initial", "2024-01-31")], 25)).toMatchObject({ source: "initial", expiresOn: "2026-02-28" });
  });
  it("avec recyclage en cours : le plus récent fait foi", () => {
    const r = familyExpiry([c("initial", "2020-01-01", "2030-01-01"), c("recurrent", "2023-01-01", "2025-01-01"), c("recurrent", "2024-06-01", "2026-06-01")], 24);
    expect(r).toMatchObject({ source: "recurrent", expiresOn: "2026-06-01" });
  });
  it("recyclage sans échéance : date + périodicité ; recyclages archivés ignorés", () => {
    expect(familyExpiry([c("recurrent", "2025-03-15")], 12).expiresOn).toBe("2026-03-15");
    expect(familyExpiry([c("initial", "2022-01-01", "2027-01-01"), c("recurrent", "2025-01-01", "2026-01-01", "2025-06-01")], null)).toMatchObject({ source: "initial", expiresOn: "2027-01-01" });
  });
  it("rien d'exploitable : aucune échéance", () => {
    expect(familyExpiry([], 12)).toEqual({ source: null, cert: null, expiresOn: null });
  });
});
