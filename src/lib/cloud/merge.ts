import { PARENT_TABLE, TABLES, type Snapshot } from "@/lib/db/repo";

/**
 * Fusion du dossier entre appareils (PC, iPhone…), fiche par fiche, à partir de l'état commun de la
 * dernière synchronisation (`base`) :
 * - une fiche modifiée d'un seul côté prend cette modification (ajout, changement ou suppression) ;
 * - modifiée des deux côtés : la plus récente (`updated_at`) l'emporte ;
 * - supprimée d'un côté mais modifiée de l'autre : elle est gardée (rien ne se perd sans qu'on le veuille).
 * Sans état commun fiable (`base` null), c'est une réunion : rien n'est supprimé.
 * Le résultat est toujours cohérent : un fichier ou un justificatif ne perd jamais sa fiche.
 */

type Row = Record<string, unknown>;
type Collection = keyof Snapshot;

const COLLECTIONS: Collection[] = [...TABLES, "files", "custom_families", "family_prefs"];

const keyOf = (c: Collection, row: Row) => String(c === "family_prefs" ? row.family_id : row.id);

/** Texte stable d'une fiche (ordre des clés indifférent, `cloud_path` propre à l'appareil ignoré). */
function stable(row: Row | undefined): string {
  if (!row) return "";
  const keys = Object.keys(row)
    .filter((k) => k !== "cloud_path")
    .sort();
  return JSON.stringify(keys.map((k) => [k, row[k]]));
}

function newer(a: Row, b: Row): Row {
  const ta = typeof a.updated_at === "string" ? a.updated_at : "";
  const tb = typeof b.updated_at === "string" ? b.updated_at : "";
  return tb > ta ? b : a;
}

export const emptySnapshot = (): Snapshot =>
  Object.fromEntries(COLLECTIONS.map((c) => [c, []])) as unknown as Snapshot;

function index(s: Snapshot | null, c: Collection): Map<string, Row> {
  const rows = (s?.[c] ?? []) as unknown as Row[];
  return new Map(rows.map((r) => [keyOf(c, r), r]));
}

export function mergeSnapshots(base: Snapshot | null, local: Snapshot, remote: Snapshot): Snapshot {
  const out = emptySnapshot() as unknown as Record<Collection, Row[]>;
  const all = { base: {} as Record<Collection, Map<string, Row>>, local: {} as Record<Collection, Map<string, Row>>, remote: {} as Record<Collection, Map<string, Row>> };

  for (const c of COLLECTIONS) {
    const b = index(base, c);
    const l = index(local, c);
    const r = index(remote, c);
    all.base[c] = b;
    all.local[c] = l;
    all.remote[c] = r;
    const keys = new Set([...l.keys(), ...r.keys()]);
    for (const k of keys) {
      const lr = l.get(k);
      const rr = r.get(k);
      const br = base ? b.get(k) : undefined;
      const [sl, sr, sb] = [stable(lr), stable(rr), stable(br)];
      let pick: Row | undefined;
      if (sl === sr) pick = lr;
      else if (base && sl === sb) pick = rr; // changé seulement de l'autre côté (y compris supprimé)
      else if (base && sr === sb) pick = lr; // changé seulement ici
      else if (lr && rr) pick = newer(lr, rr);
      else pick = lr ?? rr; // supprimé d'un côté, modifié (ou ajouté) de l'autre : on garde
      if (pick) out[c].push({ ...pick });
    }
  }

  repair(out, all);
  return out as unknown as Snapshot;
}

/** Retrouve une fiche disparue dans l'une des versions (ici d'abord). */
function revive(all: { base: Record<Collection, Map<string, Row>>; local: Record<Collection, Map<string, Row>>; remote: Record<Collection, Map<string, Row>> }, c: Collection, id: string): Row | undefined {
  return all.local[c].get(id) ?? all.remote[c].get(id) ?? all.base[c].get(id);
}

function repair(
  out: Record<Collection, Row[]>,
  all: { base: Record<Collection, Map<string, Row>>; local: Record<Collection, Map<string, Row>>; remote: Record<Collection, Map<string, Row>> },
) {
  const has = (c: Collection, id: string) => out[c].some((r) => r.id === id);
  const bring = (c: Collection, id: string): boolean => {
    if (has(c, id)) return true;
    const row = revive(all, c, id);
    if (!row) return false;
    out[c].push({ ...row });
    return true;
  };

  // Recyclage d'une qualification supprimée ailleurs : la qualification revient.
  for (const cert of out.certificates) {
    const q = cert.qualification_id;
    if (typeof q === "string" && !bring("qualifications", q)) cert.qualification_id = null;
  }
  // Justificatif d'expérience : son matériel revient, sinon le justificatif ne peut pas être gardé.
  out.experience_records = out.experience_records.filter((r) => bring("materials", String(r.material_id)));
  // Fichier : sa fiche revient, sinon le fichier est retiré.
  out.files = out.files.filter((f) => {
    const table = PARENT_TABLE[f.parent_type as keyof typeof PARENT_TABLE];
    return table ? bring(table, String(f.parent_id)) : false;
  });
  // Famille personnelle encore utilisée : elle revient.
  for (const cert of out.certificates) {
    for (const fid of (cert.family_ids as string[] | undefined) ?? []) {
      if (!fid.startsWith("ref:")) bring("custom_families", fid);
    }
  }
  // Deux familles du même nom créées sur deux appareils : la seconde est renommée.
  const names = new Set<string>();
  for (const fam of out.custom_families.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) {
    let name = String(fam.name);
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${fam.name} (${n})`;
    fam.name = name;
    names.add(name.toLowerCase());
  }
  // Un nom de fichier interne ne peut servir qu'une fois.
  const stored = new Set<string>();
  out.files = out.files.filter((f) => !stored.has(String(f.stored_name)) && stored.add(String(f.stored_name)));
}

/** Deux dossiers identiques (pour éviter des écritures inutiles). */
export function sameSnapshot(a: Snapshot, b: Snapshot): boolean {
  return COLLECTIONS.every((c) => {
    const x = index(a, c);
    const y = index(b, c);
    if (x.size !== y.size) return false;
    for (const [k, v] of x) if (stable(v) !== stable(y.get(k))) return false;
    return true;
  });
}
