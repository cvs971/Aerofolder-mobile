/**
 * Catégories d'expérience : sélecteur simplifié B1 / B2 / B1/B2 / C.
 *
 * « B1/B2 » n'est PAS une catégorie réglementaire : c'est la sélection combinée de B1 et de B2.
 * En base, on enregistre donc les deux valeurs ["B1", "B2"], comme avant. Les valeurs existantes
 * (B1, B2, other) restent valides et lisibles ; « C » est la seule valeur ajoutée.
 * Les sous-catégories détaillées de la licence (B1.1, B2L…) ne sont pas concernées ici.
 */
type Tr = (text: string, vars?: Record<string, string | number>) => string;
const same: Tr = (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? "")) : text);

export const CATEGORY_CHOICES = [
  { value: "B1", label: "B1", categories: ["B1"] },
  { value: "B2", label: "B2", categories: ["B2"] },
  { value: "B1B2", label: "B1/B2", categories: ["B1", "B2"] },
  { value: "C", label: "C", categories: ["C"] },
] as const;

export type CategoryChoice = (typeof CATEGORY_CHOICES)[number]["value"];

/** Valeur de formulaire : conserver telle quelle la catégorie d'origine d'un ancien enregistrement. */
export const KEEP_ORIGINAL = "orig";

const key = (cats: readonly string[]) => [...new Set(cats)].sort().join(",");

/** Le choix simplifié qui correspond exactement à ces catégories, ou null (ancienne valeur atypique). */
export function choiceFromCategories(cats: readonly string[]): CategoryChoice | null {
  const k = key(cats);
  return CATEGORY_CHOICES.find((c) => key(c.categories) === k)?.value ?? null;
}

export function categoriesFromChoice(choice: string): string[] | null {
  const found = CATEGORY_CHOICES.find((c) => c.value === choice);
  return found ? [...found.categories] : null;
}

/** Libellé compact : ["B1","B2"] devient « B1/B2 ». Les anciennes valeurs restent affichables. */
export function categoryLabel(cats: readonly string[], t: Tr = same): string {
  const set = new Set(cats);
  const parts: string[] = [];
  if (set.has("B1") && set.has("B2")) parts.push("B1/B2");
  else if (set.has("B1")) parts.push("B1");
  else if (set.has("B2")) parts.push("B2");
  if (set.has("C")) parts.push("C");
  if (set.has("other")) parts.push(t("Autre"));
  return parts.join(" · ") || t("Non précisée");
}

/** Libellé d'un enregistrement : gère l'ancienne valeur « Autre » avec son intitulé libre, sans la perdre. */
export function recordCategoryLabel(cats: readonly string[], otherLabel?: string | null, t: Tr = same): string {
  const main = cats.filter((c) => c !== "other");
  if (!cats.includes("other")) return categoryLabel(cats, t);
  const other = otherLabel?.trim() || t("Autre");
  return main.length > 0 ? `${categoryLabel(main, t)} · ${other}` : other;
}

/** Options du sélecteur. Une ancienne valeur atypique reste sélectionnable pour ne rien modifier sans le vouloir. */
export function categoryOptions(existing?: readonly string[], t: Tr = same): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = CATEGORY_CHOICES.map((c) => ({ value: c.value, label: c.label }));
  if (existing && existing.length > 0 && choiceFromCategories(existing) === null) {
    options.push({ value: KEEP_ORIGINAL, label: t("{label} (valeur d'origine)", { label: categoryLabel(existing, t) }) });
  }
  return options;
}

/* ---- Filtres ---- */

export type CategoryFilter = "" | CategoryChoice | "other";

export function parseCategoryFilter(v: string): CategoryFilter {
  return v === "B1" || v === "B2" || v === "B1B2" || v === "C" || v === "other" ? v : "";
}

/** B1 : contient B1 (y compris B1/B2) ; B1/B2 : contient B1 ET B2 ; C : contient C ; other : ancienne valeur « Autre ». */
export function matchesCategoryFilter(cats: readonly string[], filter: CategoryFilter): boolean {
  if (filter === "") return true;
  if (filter === "B1B2") return cats.includes("B1") && cats.includes("B2");
  return cats.includes(filter);
}

/* ---- Profil : catégories détaillées de la licence, présentées de façon compacte ---- */

const DETAILED_TO_SIMPLE: Record<string, string> = { "B1.1": "B1", "B1.2": "B1", "B1.3": "B1", "B1.4": "B1", B2: "B2", B2L: "B2" };

/** ["B1.1","B2"] devient « B1/B2 » ; ["B1.3"] devient « B1 » ; les autres catégories (A, B3, C) sont conservées. */
export function simplifyLicenceCategories(cats: readonly string[]): string {
  const simple = new Set(cats.map((c) => DETAILED_TO_SIMPLE[c] ?? c));
  const parts: string[] = [];
  if (simple.has("A")) parts.push("A");
  if (simple.has("B1") && simple.has("B2")) parts.push("B1/B2");
  else if (simple.has("B1")) parts.push("B1");
  else if (simple.has("B2")) parts.push("B2");
  if (simple.has("B3")) parts.push("B3");
  if (simple.has("C")) parts.push("C");
  return parts.join(" · ");
}

/** Ligne de profil : « B1/B2 · ATR 72-600 ». Sans catégorie renseignée, seule la désignation est affichée. */
export function qualificationLine(q: { categories: readonly string[]; designation: string }): string {
  const cats = simplifyLicenceCategories(q.categories);
  return cats ? `${cats} · ${q.designation}` : q.designation;
}
