import { mark } from "@/lib/i18n/translate";

import { addMonths, isIsoDate } from "./dates";
import { certificateGroup } from "./status";

/**
 * Familles de formation : une liste de choix, jamais une liste obligatoire.
 * - la RÉFÉRENCE est fournie par l'app (identique pour tous, non modifiable) ;
 * - l'utilisateur peut masquer une famille, changer sa périodicité pour lui-même, ou créer les siennes.
 *
 * Références relevées le 2026-09-19 (comme la version web) dans : EASA, annexe II à la décision
 * ED 2022/011/R (AMC et GM Part-145) et EASA AMC 20-22 (annexe III à la décision ED 2008/007/R).
 * Ce sont des moyens acceptables de conformité : la décision relève de l'organisme et de l'autorité.
 */
export type ReferenceFamily = {
  id: `ref:${string}`;
  name: string;
  description: string;
  group: string | null;
  recurrenceMonths: number | null;
  source: string;
  scope: string;
  levels: string[];
};

export const REFERENCE_VERIFIED_ON = "2026-09-19";

export const REFERENCE_FAMILIES: ReferenceFamily[] = [
  {
    id: "ref:human_factors",
    name: mark("Facteurs humains"),
    description: mark("Formation à la sécurité incluant les facteurs humains : formation initiale, puis formation continue."),
    group: "Facteurs humains / SGS",
    recurrenceMonths: 24,
    source: mark(
      "EASA, Part-145, AMC4 145.A.30(e) : formation continue « in each 2-year period » ; voir aussi AMC1 145.A.35(d). Texte : annexe II à la décision ED 2022/011/R.",
    ),
    scope: mark("Personnel d'un organisme Part-145 selon la fonction. L'organisme décide des personnes concernées et des modalités."),
    levels: [],
  },
  {
    id: "ref:ewis",
    name: "EWIS",
    description: mark("Systèmes d'interconnexion de câblage électrique."),
    group: null,
    recurrenceMonths: 24,
    source: mark(
      "EASA, AMC 20-22, point 8.b : rappel « in a period not exceeding two years » (annexe III à la décision ED 2008/007/R). Part-145, AMC5 145.A.30(e) : l'organisme évalue le besoin.",
    ),
    scope: mark("À évaluer par l'organisme selon la fonction. Ce n'est pas une obligation générale pour tout technicien."),
    levels: [],
  },
  {
    id: "ref:fuel_tank_safety",
    name: "Fuel Tank Safety",
    description: mark("Sécurité des réservoirs de carburant. Liée à CDCCL : un même certificat peut couvrir les deux."),
    group: "Fuel Tank Safety / CDCCL",
    recurrenceMonths: 24,
    source: mark("EASA, Part-145, annexe IV à AMC5 145.A.30(e) : recyclage « in each 2-year period » (annexe II à la décision ED 2022/011/R)."),
    scope: mark("Personnel d'un organisme Part-145 qui planifie, réalise, supervise, inspecte et certifie la maintenance des aéronefs concernés."),
    levels: [mark("Phase 1 - Sensibilisation"), mark("Phase 2 - Formation détaillée")],
  },
  {
    id: "ref:cdccl",
    name: "CDCCL",
    description: mark("Limitations de configuration critique pour la conception. Liée à Fuel Tank Safety."),
    group: "Fuel Tank Safety / CDCCL",
    recurrenceMonths: 24,
    source: mark("Pas de périodicité distincte : les CDCCL sont traités dans la formation Fuel Tank Safety (annexe IV à AMC5 145.A.30(e))."),
    scope: mark("Celui de la formation Fuel Tank Safety liée ; l'organisme évalue le besoin."),
    levels: [mark("Phase 1 - Sensibilisation"), mark("Phase 2 - Formation détaillée")],
  },
  {
    id: "ref:sgs",
    name: "SGS / SMS",
    description: mark("Système de gestion de la sécurité (SMS)."),
    group: "Facteurs humains / SGS",
    recurrenceMonths: 24,
    source: mark("EASA, Part-145, AMC4 145.A.30(e) : même période de 2 ans que les facteurs humains (annexe II à la décision ED 2022/011/R)."),
    scope: mark("Personnel d'un organisme Part-145 selon la fonction. Un même certificat peut couvrir la sécurité, les facteurs humains et le SGS."),
    levels: [],
  },
];

/** Réglages personnels d'une famille (ne modifient jamais la référence). */
export type FamilyPref = { family_id: string; visible: boolean; recurrence_overridden: boolean; recurrence_months: number | null };

/** Famille créée par l'utilisateur. */
export type CustomFamily = { id: string; name: string; recurrence_months: number | null };

export type RuleSource = "reference" | "personal" | "custom";

/** Famille telle que l'utilisateur la voit : valeurs effectives (réglage personnel, sinon référence). */
export type Family = {
  id: string;
  name: string;
  description: string | null;
  group: string | null;
  recurrenceMonths: number | null;
  source: RuleSource;
  reference: ReferenceFamily | null;
  levels: string[];
  visible: boolean;
};

export function isReferenceId(id: string): boolean {
  return id.startsWith("ref:");
}

export function effectiveFamilies(prefs: FamilyPref[], custom: CustomFamily[]): Family[] {
  const byId = new Map(prefs.map((p) => [p.family_id, p]));
  const refs: Family[] = REFERENCE_FAMILIES.map((r) => {
    const p = byId.get(r.id);
    const overridden = p?.recurrence_overridden ?? false;
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      group: r.group,
      recurrenceMonths: overridden ? (p?.recurrence_months ?? null) : r.recurrenceMonths,
      source: overridden ? "personal" : "reference",
      reference: r,
      levels: r.levels,
      visible: p?.visible ?? true,
    };
  });
  const own: Family[] = custom.map((c) => ({
    id: c.id,
    name: c.name,
    description: null,
    group: null,
    recurrenceMonths: c.recurrence_months,
    source: "custom",
    reference: null,
    levels: [],
    visible: byId.get(c.id)?.visible ?? true,
  }));
  return [...refs, ...own];
}

/* ---- Règle d'échéance ---- */

type RuleFamily = Pick<Family, "name" | "recurrenceMonths" | "source">;

export type ExpiryRule =
  | { status: "none" }
  | { status: "single"; months: number; names: string[]; source: RuleSource }
  | { status: "conflict"; rules: { months: number; names: string[] }[] };

/**
 * Périodicité applicable aux familles choisies, pour un RECYCLAGE seulement (la formation initiale
 * n'a pas de périodicité). Plusieurs familles avec des règles différentes : aucun choix silencieux,
 * l'utilisateur saisit la date.
 */
export function expiryRule(families: RuleFamily[], kind: "initial" | "recurrent"): ExpiryRule {
  if (kind !== "recurrent") return { status: "none" };
  const byMonths = new Map<number, RuleFamily[]>();
  for (const f of families) {
    if (f.recurrenceMonths === null) continue;
    byMonths.set(f.recurrenceMonths, [...(byMonths.get(f.recurrenceMonths) ?? []), f]);
  }
  if (byMonths.size === 0) return { status: "none" };
  if (byMonths.size > 1) return { status: "conflict", rules: [...byMonths].map(([months, fs]) => ({ months, names: fs.map((f) => f.name) })) };
  const [[months, fs]] = [...byMonths] as [[number, RuleFamily[]]];
  const source: RuleSource = fs.every((f) => f.source === "custom")
    ? "custom"
    : fs.some((f) => f.source !== "reference")
      ? "personal"
      : "reference";
  return { status: "single", months, names: fs.map((f) => f.name), source };
}

export const RULE_SOURCE_LABEL: Record<RuleSource, string> = {
  reference: mark("référence EASA"),
  personal: mark("votre paramètre"),
  custom: mark("paramétrée par vous"),
};

/** Échéance proposée : date de formation + périodicité. */
export function computeExpiry(trainedOn: string, months: number): string | null {
  return isIsoDate(trainedOn) ? addMonths(trainedOn, months) : null;
}

export function describeMonths(months: number | null, t: (text: string, vars?: Record<string, number>) => string): string {
  if (months === null) return t("aucune périodicité");
  if (months % 12 === 0) return t(months / 12 > 1 ? "{y} ans ({m} mois)" : "{y} an ({m} mois)", { y: months / 12, m: months });
  return t("{m} mois", { m: months });
}

/** Suggestion d'intitulé, modifiable : « EWIS - recyclage ». Vide tant qu'aucune famille n'est choisie. */
export function suggestTitle(familyNames: string[], kind: "initial" | "recurrent", t: (text: string) => string): string {
  if (familyNames.length === 0) return "";
  const names = familyNames.length > 3 ? [...familyNames.slice(0, 3), "…"] : familyNames;
  return `${names.join(" / ")} - ${t(kind === "initial" ? "formation initiale" : "recyclage")}`;
}

/** Familles liées non choisies (même groupe qu'une famille choisie) : proposées, jamais cochées d'office. */
export function linkedSuggestions(all: Family[], selectedIds: string[]): Family[] {
  const groups = new Set(all.filter((f) => selectedIds.includes(f.id) && f.group).map((f) => f.group));
  return all.filter((f) => !selectedIds.includes(f.id) && f.group !== null && groups.has(f.group));
}

/* ---- Recyclages précédents ---- */

export type RecurrenceCandidate = {
  id: string;
  title: string;
  kind: "initial" | "recurrent";
  trained_on: string;
  expires_on: string | null;
  archived_at: string | null;
  family_ids: string[];
};

/**
 * Recyclages en cours que « Archiver le recyclage précédent » archiverait :
 * jamais une formation initiale ni un certificat déjà archivé (un recyclage expiré, lui, est remplacé) ; seulement un recyclage
 * plus ancien (ou de même date) que le nouveau, qui partage au moins une des familles choisies.
 */
export function previousRecurrences(
  candidates: RecurrenceCandidate[],
  o: { excludeId?: string | null; familyIds: string[]; trainedOn: string },
): RecurrenceCandidate[] {
  if (!o.trainedOn) return [];
  return candidates.filter(
    (c) =>
      c.id !== o.excludeId &&
      c.kind === "recurrent" &&
      certificateGroup(c) === "current" &&
      c.trained_on <= o.trainedOn &&
      c.family_ids.some((f) => o.familyIds.includes(f)),
  );
}

/**
 * Échéance en vigueur d'une qualification (même règle que la version web) : celle de son recyclage
 * actuel s'il en existe un, sinon celle de la qualification initiale. À défaut d'échéance saisie,
 * elle est calculée à partir de la date (du recyclage, sinon d'obtention) + la périodicité.
 */
export function qualificationExpiryOf(
  q: { expires_on: string | null; obtained_on: string | null; recurrence_months: number | null },
  current: { expires_on: string | null; trained_on: string } | null | undefined,
): string | null {
  const saisie = current ? current.expires_on : q.expires_on;
  if (saisie) return saisie;
  const depuis = current ? current.trained_on : q.obtained_on;
  return q.recurrence_months && depuis ? computeExpiry(depuis, q.recurrence_months) : null;
}

type DatedCert = { kind: "initial" | "recurrent"; trained_on: string; expires_on: string | null; archived_at: string | null };

/**
 * Échéance en vigueur d'une famille de formation (même règle que les qualifications et que la version web) :
 * celle du recyclage en cours le plus récent (non archivé, même expiré) s'il en existe un, sinon celle de la
 * formation initiale la plus récente. À défaut d'échéance saisie : date de formation + périodicité.
 */
export function familyExpiry<C extends DatedCert>(
  certs: readonly C[],
  months: number | null,
): { source: "recurrent" | "initial" | null; cert: C | null; expiresOn: string | null } {
  const latestOf = (kind: DatedCert["kind"]) =>
    certs.filter((c) => c.kind === kind && (kind === "initial" || !c.archived_at)).reduce<C | null>((best, c) => (!best || c.trained_on > best.trained_on ? c : best), null);
  const cert = latestOf("recurrent") ?? latestOf("initial");
  if (!cert) return { source: null, cert: null, expiresOn: null };
  const expiresOn = cert.expires_on ?? (months ? computeExpiry(cert.trained_on, months) : null);
  return { source: cert.kind, cert, expiresOn };
}
