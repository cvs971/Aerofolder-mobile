import { DatabaseSync } from "node:sqlite";

import { createRepo } from "@/lib/db/repo";
import { migrate } from "@/lib/db/schema";
import type { Db, SqlValue } from "@/lib/db/types";

/** Base SQLite en mémoire (moteur de Node), avec la même interface que dans l'app. */
export function memoryDb(): Db {
  const raw = new DatabaseSync(":memory:");
  let depth = 0;
  return {
    exec: (sql) => raw.exec(sql),
    run: (sql, params: SqlValue[] = []) => void raw.prepare(sql).run(...params),
    all: <T>(sql: string, params: SqlValue[] = []) => raw.prepare(sql).all(...params) as T[],
    get: <T>(sql: string, params: SqlValue[] = []) => (raw.prepare(sql).get(...params) as T | undefined) ?? null,
    transaction(task) {
      if (depth > 0) return task();
      depth++;
      raw.exec("BEGIN");
      try {
        task();
        raw.exec("COMMIT");
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      } finally {
        depth--;
      }
    },
  };
}

/** Dépôt sur une base neuve, avec identifiants et horloge prévisibles. */
export function testRepo(start = "2026-10-22T10:00:00.000Z") {
  const db = memoryDb();
  migrate(db);
  let n = 0;
  let t = Date.parse(start);
  const repo = createRepo(db, {
    newId: () => `id-${++n}`,
    now: () => new Date((t += 1000)).toISOString(),
  });
  return { db, repo };
}
