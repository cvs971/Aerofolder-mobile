export type SqlValue = string | number | null;

/**
 * Accès minimal à SQLite, indépendant du moteur : expo-sqlite dans l'app, node:sqlite dans les tests.
 * Toutes les opérations sont synchrones (la base est locale et petite).
 */
export interface Db {
  exec(sql: string): void;
  run(sql: string, params?: SqlValue[]): void;
  all<T>(sql: string, params?: SqlValue[]): T[];
  get<T>(sql: string, params?: SqlValue[]): T | null;
  transaction(task: () => void): void;
}

/** Fournisseurs d'identifiants et d'horodatage, remplaçables dans les tests. */
export type Clock = { newId: () => string; now: () => string };
