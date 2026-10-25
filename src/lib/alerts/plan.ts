import type { Deadline } from "@/lib/db/repo";
import { fromIso } from "@/lib/dossier/dates";
import { daysUntil } from "@/lib/dossier/status";

/**
 * Rappels d'échéance : notifications locales programmées sur le téléphone (aucun serveur).
 * Seules les dates saisies par l'utilisateur sont utilisées ; aucune échéance n'est supposée.
 */

/** Délais proposés, en jours avant l'échéance (0 = le jour même). */
export const OFFSET_CHOICES = [180, 90, 60, 30, 14, 7, 1, 0] as const;

/** `discreet` : texte sans intitulé du document, pour l'écran verrouillé. */
export type AlertSettings = { enabled: boolean; offsets: number[]; hour: number; discreet: boolean };

export const DEFAULT_SETTINGS: AlertSettings = { enabled: false, offsets: [90, 30, 7, 0], hour: 9, discreet: false };

/** iOS garde au plus 64 notifications programmées par app : on programme les plus proches. */
export const MAX_SCHEDULED = 60;

export type PlannedReminder = {
  key: string;
  date: Date;
  deadline: Deadline;
  /** Jours restants au moment du rappel (0 = jour de l'échéance). */
  daysLeft: number;
};

export function parseSettings(raw: string | null): AlertSettings {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<AlertSettings>) : {};
    const offsets = Array.isArray(v.offsets) ? v.offsets.filter((o) => (OFFSET_CHOICES as readonly number[]).includes(o)) : DEFAULT_SETTINGS.offsets;
    const hour = Number.isInteger(v.hour) && v.hour! >= 0 && v.hour! <= 23 ? v.hour! : DEFAULT_SETTINGS.hour;
    return { enabled: v.enabled === true, offsets: [...new Set(offsets)].sort((a, b) => b - a), hour, discreet: v.discreet === true };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/**
 * Rappels à programmer : pour chaque échéance et chaque délai choisi, un rappel à l'heure choisie,
 * seulement s'il tombe dans le futur. Une échéance déjà dépassée ne génère rien (elle est déjà signalée
 * sur l'accueil). Les plus proches d'abord, dans la limite de MAX_SCHEDULED.
 */
export function planReminders(deadlines: Deadline[], settings: AlertSettings, now: Date = new Date()): PlannedReminder[] {
  if (!settings.enabled || settings.offsets.length === 0) return [];
  const out: PlannedReminder[] = [];
  for (const d of deadlines) {
    if (daysUntil(d.expiresOn, now) < 0) continue;
    for (const offset of settings.offsets) {
      const date = fromIso(d.expiresOn);
      date.setDate(date.getDate() - offset);
      date.setHours(settings.hour, 0, 0, 0);
      if (date.getTime() <= now.getTime()) continue;
      out.push({ key: `${d.parentType}:${d.id}:${offset}`, date, deadline: d, daysLeft: offset });
    }
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, MAX_SCHEDULED);
}

/** Empreinte des rappels : on ne reprogramme que si elle change. */
export function planSignature(plan: PlannedReminder[], locale: string, discreet = false): string {
  return `${locale}|${discreet ? "d" : ""}|${plan.map((p) => `${p.key}@${p.date.getTime()}|${p.deadline.title}`).join(";")}`;
}
