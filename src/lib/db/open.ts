import { openDatabaseSync } from "expo-sqlite";

import type { Db } from "./types";

/** Rien à préparer sur le téléphone : la base s'ouvre directement. (Voir open.web.ts pour le navigateur.) */
export async function prepareDb(): Promise<void> {}

/** Base du dossier, dans l'espace privé de l'app (supprimée avec l'app, jamais envoyée ailleurs). */
export function openDb(): Db {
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
