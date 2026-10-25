import type { Locale } from "./config";
import { makeT, type TFunction } from "./translate";

const INTL: Record<Locale, string> = { fr: "fr-FR", en: "en-GB" };

function parse(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Formats dépendant de la langue : dates, tailles, pluriels, délais. Mêmes règles que lib/dossier/format. */
export function makeFormat(locale: Locale, t: TFunction = makeT(locale)) {
  const long = new Intl.DateTimeFormat(INTL[locale], { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const short = new Intl.DateTimeFormat(INTL[locale], { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
  const date = (value: string | null | undefined) => {
    const d = parse(value);
    return d ? long.format(d) : null;
  };
  return {
    locale,
    intl: INTL[locale],
    date,
    dateShort: (value: string | null | undefined) => {
      const d = parse(value);
      return d ? short.format(d) : null;
    },
    period: (start: string | null, end: string | null) => {
      const a = date(start);
      const b = date(end);
      if (a && b) return t("Du {a} au {b}", { a, b });
      if (a) return t("Depuis le {a}", { a });
      if (b) return t("Jusqu'au {b}", { b });
      return null;
    },
    bytes: (bytes: number) => {
      if (bytes < 1024) return `${bytes} ${t("o")}`;
      if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} ${t("Ko")}`;
      const mb = (bytes / (1024 * 1024)).toFixed(1);
      return `${locale === "fr" ? mb.replace(".", ",") : mb} ${t("Mo")}`;
    },
    /** Le français met le singulier à 0 et 1 ; l'anglais seulement à 1. */
    plural: (n: number, one: string, many: string) => `${n} ${t((locale === "fr" ? n > 1 : n !== 1) ? many : one)}`,
    days: (days: number | null) => {
      if (days === null) return null;
      if (days === 0) return t("Aujourd'hui");
      if (days === 1) return t("Demain");
      if (days > 1) return t("Dans {n} jours", { n: days });
      if (days === -1) return t("Dépassée depuis 1 jour");
      return t("Dépassée depuis {n} jours", { n: -days });
    },
  };
}

export type Format = ReturnType<typeof makeFormat>;
