import { randomUUID } from "expo-crypto";
import { openDatabaseSync } from "expo-sqlite";
import { useMemo, useSyncExternalStore } from "react";

import { createRepo, type Repo } from "./repo";
import { migrate } from "./schema";
import type { Db } from "./types";

/** Base du dossier, dans l'espace privé de l'app (supprimée avec l'app, jamais envoyée ailleurs). */
function openDb(): Db {
  const raw = openDatabaseSync("aerofolder.db");
  let depth = 0;
  return {
    exec: (sql) => raw.execSync(sql),
    run: (sql, params = []) => void raw.runSync(sql, params),
    all: (sql, params = []) => raw.getAllSync(sql, params),
    get: (sql, params = []) => raw.getFirstSync(sql, params) ?? null,
    transaction(task) {
      // Une seule transaction à la fois : une transaction imbriquée rejoint celle en cours.
      if (depth > 0) return task();
      depth++;
      try {
        raw.withTransactionSync(task);
      } finally {
        depth--;
      }
    },
  };
}

let instance: Repo | null = null;
let version = 0;
const listeners = new Set<() => void>();

function repo(): Repo {
  if (!instance) {
    const db = openDb();
    migrate(db);
    instance = createRepo(db, { newId: randomUUID, now: () => new Date().toISOString() });
  }
  return instance;
}

/** Signale une modification : les écrans abonnés relisent leurs données. */
function notify() {
  version++;
  for (const l of listeners) l();
}

/** Lecture seule. */
export function read<T>(fn: (r: Repo) => T): T {
  return fn(repo());
}

/** Écriture, puis rafraîchissement des écrans. */
export function write<T>(fn: (r: Repo) => T): T {
  try {
    return fn(repo());
  } finally {
    notify();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Numéro de version des données : change à chaque écriture (pour déclencher un traitement en arrière-plan). */
export function useDataVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

/** Données d'un écran, relues après chaque écriture (lecture locale et synchrone). */
export function useData<T>(fn: (r: Repo) => T): T {
  const v = useSyncExternalStore(subscribe, () => version);
  // `v` n'est pas lu dans le calcul : c'est lui qui force la relecture après une écriture.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => fn(repo()), [v, fn]);
}
