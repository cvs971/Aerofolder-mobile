import type { Deadline } from "@/lib/db/repo";

/**
 * Fichier calendrier (.ics) des échéances, pour la version web : chaque échéance devient un événement
 * « journée entière » à sa date d'expiration, avec ses alarmes. C'est le Calendrier du téléphone qui
 * prévient ensuite, même si AeroFolder n'est jamais ouvert. Aucun serveur ne garde ces dates.
 */

/** Le Calendrier de l'iPhone ne garde que deux alarmes par événement. */
export const MAX_ALARMS = 2;

export type IcsOptions = {
  /** Jours avant l'échéance (0 = le jour même), au plus MAX_ALARMS. */
  offsets: number[];
  /** Heure de l'alarme (0–23). */
  hour: number;
  /** Titre de l'événement : « Échéance : … ». */
  title: (d: Deadline) => string;
  description: (d: Deadline) => string;
  /** Horodatage de création (UTC), injectable pour les tests. */
  now?: Date;
};

/** Échappement du texte ICS (RFC 5545 §3.3.11). */
function text(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lignes de 75 octets au plus, les suivantes commençant par une espace (RFC 5545 §3.1). */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = "";
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join("\r\n ");
}

const ymd = (iso: string) => iso.replace(/-/g, "");

function nextDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d! + 1));
  return date.toISOString().slice(0, 10);
}

function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Déclencheur relatif au début de la journée de l'échéance : `offset` jours avant, à `hour` heures. */
export function trigger(offset: number, hour: number): string {
  const hours = offset * 24 - hour;
  if (hours === 0) return "PT0H";
  return hours > 0 ? `-PT${hours}H` : `PT${-hours}H`;
}

export function buildIcs(deadlines: Deadline[], o: IcsOptions): string {
  const offsets = [...new Set(o.offsets)].sort((a, b) => b - a).slice(0, MAX_ALARMS);
  const now = stamp(o.now ?? new Date());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AeroFolder//Echeances//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const d of deadlines) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${d.parentType}-${d.id}-${ymd(d.expiresOn)}@aerofolder`,
      `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${ymd(d.expiresOn)}`,
      `DTEND;VALUE=DATE:${ymd(nextDay(d.expiresOn))}`,
      `SUMMARY:${text(o.title(d))}`,
      `DESCRIPTION:${text(o.description(d))}`,
      "TRANSP:TRANSPARENT",
    );
    for (const offset of offsets) {
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${text(o.title(d))}`, `TRIGGER:${trigger(offset, o.hour)}`, "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
