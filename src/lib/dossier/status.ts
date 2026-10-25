/**
 * Statuts d'échéance : uniquement un calcul sur la DATE SAISIE par l'utilisateur.
 * Ce n'est ni une vérification ni une attestation de conformité réglementaire, et aucune durée de
 * validité n'est supposée : sans date d'échéance, le statut est « Sans échéance », jamais « Valide ».
 */
import { mark } from "@/lib/i18n/translate";

export type StatusTone = "ok" | "watch" | "warn" | "danger" | "expired" | "idle";

export type ExpiryStatus = {
  key: "none" | "valid" | "watch" | "renew" | "urgent" | "expired";
  label: string;
  tone: StatusTone;
  /** Jours restants (négatif si dépassée), null sans échéance. */
  days: number | null;
};

export const THRESHOLDS = { watch: 180, renew: 90, urgent: 30 } as const;

const DAY = 86_400_000;

/** Date du jour « AAAA-MM-JJ » selon le calendrier local du téléphone. */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Nombre de jours entre aujourd'hui (date locale) et une date « AAAA-MM-JJ ». */
export function daysUntil(isoDate: string, today: Date = new Date()): number {
  const target = Date.parse(`${isoDate}T00:00:00Z`);
  const start = Date.parse(`${todayIso(today)}T00:00:00Z`);
  return Math.round((target - start) / DAY);
}

export function expiryStatus(expiresOn: string | null | undefined, today: Date = new Date()): ExpiryStatus {
  if (!expiresOn) return { key: "none", label: mark("Sans échéance"), tone: "idle", days: null };
  const days = daysUntil(expiresOn, today);
  if (Number.isNaN(days)) return { key: "none", label: mark("Sans échéance"), tone: "idle", days: null };
  if (days < 0) return { key: "expired", label: mark("Expiré"), tone: "expired", days };
  if (days <= THRESHOLDS.urgent) return { key: "urgent", label: mark("Urgent"), tone: "danger", days };
  if (days <= THRESHOLDS.renew) return { key: "renew", label: mark("À renouveler"), tone: "warn", days };
  if (days <= THRESHOLDS.watch) return { key: "watch", label: mark("À surveiller"), tone: "watch", days };
  return { key: "valid", label: mark("Valide"), tone: "ok", days };
}

export const STATUS_DISCLAIMER = mark(
  "Les statuts sont calculés à partir des dates que vous saisissez. AeroFolder ne vérifie pas la conformité réglementaire : elle relève de votre organisme.",
);

export type CertificateGroup = "initial" | "current" | "archive";

/**
 * Classement d'un certificat dans sa famille.
 * - « initial » : toujours affiché à part, même ancien ou expiré ;
 * - « archive » : recyclage archivé, remplacé ou dont l'échéance est dépassée (conservé, consultable) ;
 * - « current » : recyclage non archivé, sans échéance ou à échéance non dépassée.
 */
export function certificateGroup(
  c: { kind: "initial" | "recurrent"; archived_at: string | null; expires_on: string | null },
  today: Date = new Date(),
): CertificateGroup {
  if (c.kind === "initial") return "initial";
  if (c.archived_at) return "archive";
  if (c.expires_on && daysUntil(c.expires_on, today) < 0) return "archive";
  return "current";
}
