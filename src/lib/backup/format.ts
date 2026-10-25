/**
 * Mise en forme de la sauvegarde ZIP : noms de dossiers et de fichiers valables sur
 * Windows, macOS, iOS et Android, sans doublon.
 * Logique pure, reprise de la version web : testée dans tests/backup.test.ts.
 */

const FORBIDDEN = /[\\/:*?"<>|]/g;
// Caractères de contrôle (U+0000 à U+001F et U+007F) : interdits dans un nom de fichier.
const CONTROL = new RegExp("[\\u0000-\\u001f\\u007f]", "g");
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Un segment de chemin sûr : jamais « .. », ni séparateur, ni nom réservé de Windows. */
export function safeSegment(raw: string | null | undefined, fallback: string, max = 80): string {
  let s = (raw ?? "").normalize("NFC").replace(CONTROL, "").replace(FORBIDDEN, "-").replace(/\s+/g, " ").trim();
  s = s.replace(/^[.\s]+|[.\s]+$/g, "");
  if (s.length > max) s = s.slice(0, max).replace(/[.\s]+$/g, "");
  if (!s) s = fallback;
  if (RESERVED.test(s.split(".")[0] ?? "")) s = `${s}_`;
  return s;
}

/** Nom de fichier sûr, extension conservée (tronqué avant l'extension si nécessaire). */
export function safeFileName(raw: string, fallback: string, max = 100): string {
  const clean = safeSegment(raw, fallback, 300);
  const dot = clean.lastIndexOf(".");
  const ext = dot > 0 && clean.length - dot <= 6 ? clean.slice(dot) : "";
  const base = ext ? clean.slice(0, dot) : clean;
  return `${safeSegment(base, fallback, max - ext.length)}${ext}`;
}

/** Garantit des chemins uniques dans l'archive : « nom (2).pdf », « nom (3).pdf »… */
export class UniquePaths {
  private readonly used = new Set<string>();

  take(path: string): string {
    const key = (p: string) => p.toLowerCase();
    if (!this.used.has(key(path))) {
      this.used.add(key(path));
      return path;
    }
    const slash = path.lastIndexOf("/");
    const dir = path.slice(0, slash + 1);
    const name = path.slice(slash + 1);
    const dot = name.lastIndexOf(".");
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    for (let i = 2; ; i++) {
      const candidate = `${dir}${base} (${i})${ext}`;
      if (!this.used.has(key(candidate))) {
        this.used.add(key(candidate));
        return candidate;
      }
    }
  }
}

/** Date AAAA-MM-JJ pour les noms de dossiers : l'ordre alphabétique suit l'ordre chronologique. */
export function isoDay(value: string | null | undefined): string | null {
  return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}
