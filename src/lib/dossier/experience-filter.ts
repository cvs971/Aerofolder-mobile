import { matchesCategoryFilter, parseCategoryFilter, type CategoryFilter } from "./categories";
import type { ExperienceRecord, Material } from "./model";

export type ExperienceFilters = { q: string; kind: string; category: CategoryFilter; year: string };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function parseFilters(sp: Record<string, string | string[] | undefined>): ExperienceFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim().slice(0, 80) : "");
  return { q: one("q"), kind: one("type"), category: parseCategoryFilter(one("categorie")), year: /^\d{4}$/.test(one("annee")) ? one("annee") : "" };
}

/** La période du justificatif recouvre l'année donnée. Sans aucune date, il ne correspond à aucune année. */
export function coversYear(r: Pick<ExperienceRecord, "started_on" | "ended_on">, year: string): boolean {
  const y = Number(year);
  const start = r.started_on ? Number(r.started_on.slice(0, 4)) : r.ended_on ? Number(r.ended_on.slice(0, 4)) : null;
  const end = r.ended_on ? Number(r.ended_on.slice(0, 4)) : start;
  return start !== null && end !== null && y >= start && y <= end;
}

export function recordMatches(r: ExperienceRecord, f: ExperienceFilters): boolean {
  if (!matchesCategoryFilter(r.categories, f.category)) return false;
  if (f.year && !coversYear(r, f.year)) return false;
  return true;
}

/** Filtre les matériels. Une recherche texte porte sur le matériel et sur ses justificatifs. */
export function filterMaterials(materials: Material[], records: ExperienceRecord[], f: ExperienceFilters): Material[] {
  const q = norm(f.q);
  return materials.filter((m) => {
    if (f.kind && m.kind !== f.kind) return false;
    const mine = records.filter((r) => r.material_id === m.id);
    if ((f.category || f.year) && !mine.some((r) => recordMatches(r, f))) return false;
    if (!q) return true;
    const own = norm([m.designation, m.kind_label, m.manufacturer, m.variant].filter(Boolean).join(" "));
    return own.includes(q) || mine.some((r) => norm([r.title, r.employer].filter(Boolean).join(" ")).includes(q));
  });
}

export function yearsOf(records: ExperienceRecord[]): number[] {
  const set = new Set<number>();
  for (const r of records) {
    for (const d of [r.started_on, r.ended_on]) if (d) set.add(Number(d.slice(0, 4)));
  }
  return [...set].sort((a, b) => b - a);
}
