import type { Locale } from "./config";
import { en } from "./en";

/**
 * Traduction « à la gettext » : le texte français est la clé, le catalogue anglais la valeur.
 * - `{nom}` dans une clé marque une variable : t("Dans {n} jours", { n: 3 }).
 * - Un texte déjà assemblé côté serveur (« Dans 3 jours ») retrouve sa clé modèle par correspondance.
 * - Texte absent du catalogue : il reste en français (jamais de clé brute ni de plantage).
 */
export type Vars = Record<string, string | number>;
export type TFunction = (text: string, vars?: Vars) => string;

const PLACEHOLDER = /\{(\w+)\}/g;

function fill(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(PLACEHOLDER, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

type Pattern = { re: RegExp; names: string[]; target: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Modèles compilés une seule fois : uniquement les clés qui contiennent des variables. */
const patterns: Pattern[] = Object.entries(en)
  .filter(([key]) => key.includes("{"))
  .map(([key, target]) => {
    const names: string[] = [];
    const source = key
      .split(PLACEHOLDER)
      .map((part, i) => {
        if (i % 2 === 1) {
          names.push(part);
          return "(.+?)";
        }
        return escape(part);
      })
      .join("");
    return { re: new RegExp(`^${source}$`, "s"), names, target };
  });

export function translate(locale: Locale, text: string, vars?: Vars): string {
  if (locale === "fr" || !text) return fill(text, vars);
  const direct = en[text];
  if (direct !== undefined) return fill(direct, vars);
  if (!vars) {
    for (const p of patterns) {
      const m = p.re.exec(text);
      if (m) return fill(p.target, Object.fromEntries(p.names.map((n, i) => [n, m[i + 1]!])));
    }
  }
  return fill(text, vars);
}

export function makeT(locale: Locale): TFunction {
  return (text, vars) => translate(locale, text, vars);
}

/** Marque un texte à traduire plus tard (listes, messages de validation) sans le traduire ici. */
export const mark = <T extends string>(text: T): T => text;
