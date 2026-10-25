/** Langues de l'interface. Le français est la langue source : le texte français sert de clé de traduction. */
export const LOCALES = ["fr", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "fr";

/** Choix enregistré : une langue précise, ou celle du téléphone. */
export type LocalePreference = Locale | "auto";

export const LOCALE_LABELS: Record<Locale, string> = { fr: "Français", en: "English" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function isLocalePreference(value: unknown): value is LocalePreference {
  return value === "auto" || isLocale(value);
}

/** Langue du téléphone si elle est prise en charge, sinon le français. */
export function resolveLocale(preference: LocalePreference, deviceLanguage: string | null | undefined): Locale {
  if (preference !== "auto") return preference;
  return isLocale(deviceLanguage) ? deviceLanguage : DEFAULT_LOCALE;
}
