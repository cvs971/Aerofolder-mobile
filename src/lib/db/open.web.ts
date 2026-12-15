import initSqlJs, { type Database } from "sql.js";

import { askPersistentStorage, idbClear, idbGet, idbPut } from "@/lib/web/idb";

import type { Db, SqlValue } from "./types";

/**
 * Version web (navigateur) : SQLite tourne dans la page (sql.js) et le fichier de la base est enregistré
 * dans IndexedDB après chaque modification. Rien ne quitte le téléphone.
 */

const KEY = "aerofolder.db";
let raw: Database | null = null;

/** Charge le moteur SQLite et la base enregistrée ; à attendre avant le premier affichage. */
export async function prepareDb(): Promise<void> {
  if (raw) return;
  askPersistentStorage();
  const SQL = await initSqlJs({ locateFile: () => "/sql-wasm.wasm" });
  const saved = await idbGet("db", KEY);
  raw = saved ? new SQL.Database(saved) : new SQL.Database();
}

let dirty = false;
let saving: Promise<void> | null = null;

/** Enregistre la base dans IndexedDB, hors de toute transaction (appelé juste après la modification). */
function persist() {
  dirty = true;
  if (saving) return;
  saving = (async () => {
    // Laisse finir la transaction en cours avant de copier la base.
    await Promise.resolve();
    while (dirty && raw) {
      dirty = false;
      const bytes = raw.export();
      // export() rouvre la connexion : les réglages de connexion sont à remettre.
      raw.exec("PRAGMA foreign_keys = ON;");
      try {
        await idbPut("db", KEY, bytes);
      } catch {
        dirty = true; // nouvel essai à la prochaine modification
        break;
      }
    }
    saving = null;
  })();
}

/**
 * Efface tout AeroFolder de cet appareil (code oublié) : base, documents et réglages. La base en mémoire
 * est abandonnée d'abord, pour qu'aucun enregistrement en attente ne la réécrive.
 */
export async function eraseLocalData(): Promise<void> {
  await saving?.catch(() => undefined);
  raw = null;
  dirty = false;
  await idbClear("db");
  await idbClear("files");
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key?.startsWith("aerofolder:")) localStorage.removeItem(key);
  }
}

/** Enregistrement en attente : terminé avant de quitter la page. */
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && dirty) persist();
  });
}

export function openDb(): Db {
  if (!raw) throw new Error("Base non chargée : prepareDb() doit être attendu avant.");
  const db = raw;
  let depth = 0;

  function rows<T>(sql: string, params: SqlValue[], limit = Infinity): T[] {
    const stmt = db.prepare(sql);
    try {
      stmt.bind(params);
      const out: T[] = [];
      while (out.length < limit && stmt.step()) out.push(stmt.getAsObject() as T);
      return out;
    } finally {
      stmt.free();
    }
  }

  const changed = () => {
    if (depth === 0) persist();
  };

  return {
    exec(sql) {
      db.exec(sql);
      changed();
    },
    run(sql, params = []) {
      db.run(sql, params);
      changed();
    },
    all: (sql, params = []) => rows(sql, params),
    get: <T>(sql: string, params: SqlValue[] = []) => rows<T>(sql, params, 1)[0] ?? null,
    transaction(task) {
      if (depth > 0) return task();
      depth++;
      db.exec("BEGIN");
      try {
        task();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      } finally {
        depth--;
      }
      persist();
    },
  };
}
