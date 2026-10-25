import { useLocales } from "expo-localization";
import Storage from "expo-sqlite/kv-store";
import { createContext, use, useState, type ReactNode } from "react";

import { isLocalePreference, resolveLocale, type Locale, type LocalePreference } from "./config";
import { makeFormat, type Format } from "./format";
import { makeT, type TFunction } from "./translate";

const STORAGE_KEY = "langue";

type LocaleContextValue = {
  locale: Locale;
  preference: LocalePreference;
  setPreference: (preference: LocalePreference) => void;
  t: TFunction;
  fmt: Format;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

function readPreference(): LocalePreference {
  try {
    const saved = Storage.getItemSync(STORAGE_KEY);
    return isLocalePreference(saved) ? saved : "auto";
  } catch {
    return "auto";
  }
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<LocalePreference>(readPreference);
  const deviceLanguage = useLocales()[0]?.languageCode;
  const locale = resolveLocale(preference, deviceLanguage);

  function setPreference(next: LocalePreference) {
    setPreferenceState(next);
    try {
      Storage.setItemSync(STORAGE_KEY, next);
    } catch {
      // Le choix reste actif pour cette session même s'il n'a pas pu être enregistré.
    }
  }

  const t = makeT(locale);
  return <LocaleContext value={{ locale, preference, setPreference, t, fmt: makeFormat(locale, t) }}>{children}</LocaleContext>;
}

export function useLocale(): LocaleContextValue {
  const value = use(LocaleContext);
  if (!value) throw new Error("useLocale doit être utilisé sous LocaleProvider.");
  return value;
}

export function useT(): TFunction {
  return useLocale().t;
}

export function useFormat(): Format {
  return useLocale().fmt;
}
