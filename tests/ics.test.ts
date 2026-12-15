import { describe, expect, it } from "vitest";

import { buildIcs, trigger } from "@/lib/alerts/ics";
import type { Deadline } from "@/lib/db/repo";

const licence: Deadline = { parentType: "licence", id: "abc", title: "Licence B1, n° FR.66.1234", expiresOn: "2027-03-15" };

const options = {
  offsets: [7, 90, 30],
  hour: 9,
  title: (d: Deadline) => `Échéance : ${d.title}`,
  description: (d: Deadline) => `${d.title} expire le ${d.expiresOn}.`,
  now: new Date("2026-12-14T10:00:00.000Z"),
};

describe("fichier calendrier des échéances", () => {
  it("place l'alarme N jours avant, à l'heure choisie", () => {
    expect(trigger(30, 9)).toBe("-PT711H");
    expect(trigger(1, 9)).toBe("-PT15H");
    expect(trigger(0, 9)).toBe("PT9H");
    expect(trigger(0, 0)).toBe("PT0H");
  });

  it("crée un événement journée entière avec deux alarmes au plus (limite du Calendrier iPhone)", () => {
    const ics = buildIcs([licence], options);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("DTSTART;VALUE=DATE:20270315");
    expect(ics).toContain("DTEND;VALUE=DATE:20270316");
    expect(ics).toContain("UID:licence-abc-20270315@aerofolder");
    expect(ics).toContain("DTSTAMP:20261214T100000Z");
    // Les deux délais les plus longs sont gardés : 90 et 30 jours.
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(ics).toContain("TRIGGER:-PT2151H");
    expect(ics).toContain("TRIGGER:-PT711H");
  });

  it("échappe le texte et coupe les lignes longues", () => {
    const ics = buildIcs([{ ...licence, title: "A320, B737; \"neo\"\nligne 2 ".repeat(5) }], options);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    // Une ligne coupée reprend par une espace et se recolle à l'identique.
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain(`SUMMARY:Échéance : ${'A320\\, B737\\; "neo"\\nligne 2 '.repeat(5)}`);
  });

  it("passe au mois suivant pour la fin d'un événement en fin de mois", () => {
    const ics = buildIcs([{ ...licence, expiresOn: "2027-12-31" }], options);
    expect(ics).toContain("DTEND;VALUE=DATE:20280101");
  });
});
