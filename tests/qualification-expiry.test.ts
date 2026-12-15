import { describe, expect, it } from "vitest";

import { qualificationExpiryOf } from "@/lib/dossier/families";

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
