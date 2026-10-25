import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { resolveLocale } from "@/lib/i18n/config";
import { en } from "@/lib/i18n/en";
import { translate } from "@/lib/i18n/translate";

/** Tous les fichiers source, pour extraire les textes marqués t("…") et mark("…"). */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?)$/.test(name) ? [p] : [];
  });
}

const CALL = /(?<![\w.])(?:t|mark)\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`((?:[^`\\$]|\\.)*)`)/g;

const PLURAL = /\bplural\([^,]+,\s*"([^"]+)",\s*"([^"]+)"\)/g;

function extract(): Map<string, string> {
  const found = new Map<string, string>();
  for (const f of files("src")) {
    // Le catalogue lui-même et les exemples en commentaire de translate.ts ne sont pas des textes d'interface.
    if (/lib\/i18n\/(en|translate)\.ts$/.test(f.replace(/\\/g, "/"))) continue;
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(CALL)) {
      const text = (m[1] ?? m[2] ?? m[3] ?? "").replace(/\\(["'`\\])/g, "$1").replace(/\\n/g, "\n");
      if (!found.has(text)) found.set(text, f);
    }
    // fmt.plural(n, "singulier", "pluriel") : les deux formes sont traduites.
    for (const m of src.matchAll(PLURAL)) for (const text of [m[1]!, m[2]!]) if (!found.has(text)) found.set(text, f);
  }
  return found;
}

describe("i18n", () => {
  it("chaque texte marqué a sa traduction anglaise", () => {
    const missing = [...extract()].filter(([text]) => !(text in en)).map(([text, f]) => `${f}: ${text}`);
    expect(missing).toEqual([]);
  });

  it("les variables {x} de chaque traduction correspondent à celles de la clé", () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
    const wrong = Object.entries(en).filter(([k, v]) => vars(k) !== vars(v)).map(([k]) => k);
    expect(wrong).toEqual([]);
  });

  it("traduit et retombe sur le français pour un texte inconnu", () => {
    expect(translate("en", "Réglages")).toBe("Settings");
    expect(translate("en", "AeroFolder version {v}", { v: "1.0.0" })).toBe("AeroFolder version 1.0.0");
    expect(translate("en", "Texte inconnu")).toBe("Texte inconnu");
  });

  it("choisit la langue du téléphone si elle est prise en charge, sinon le français", () => {
    expect(resolveLocale("auto", "en")).toBe("en");
    expect(resolveLocale("auto", "de")).toBe("fr");
    expect(resolveLocale("auto", null)).toBe("fr");
    expect(resolveLocale("fr", "en")).toBe("fr");
  });
});
