/**
 * Stockage durable de la version web (navigateur) : une base IndexedDB « aerofolder » avec deux magasins,
 * « db » (le fichier SQLite du dossier) et « files » (le contenu des documents joints).
 * Uniquement importé par les fichiers *.web.ts : l'app iPhone/Android ne s'en sert pas.
 */

type StoreName = "db" | "files";

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open("aerofolder", 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("db")) db.createObjectStore("db");
        if (!db.objectStoreNames.contains("files")) db.createObjectStore("files");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        opening = null;
        reject(req.error ?? new Error("IndexedDB indisponible"));
      };
    });
  }
  return opening;
}

async function run<T>(store: StoreName, mode: IDBTransactionMode, task: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = task(tx.objectStore(store));
    let result: T;
    req.onsuccess = () => {
      result = req.result;
    };
    // On attend la fin de la transaction : une écriture n'est annoncée qu'une fois réellement enregistrée.
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error ?? req.error ?? new Error("Écriture impossible"));
    tx.onabort = () => reject(tx.error ?? new Error("Écriture interrompue"));
  });
}

export async function idbGet(store: StoreName, key: string): Promise<Uint8Array | null> {
  const v = await run<unknown>(store, "readonly", (s) => s.get(key));
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  return null;
}

export function idbPut(store: StoreName, key: string, bytes: Uint8Array): Promise<IDBValidKey> {
  return run(store, "readwrite", (s) => s.put(bytes, key));
}

export function idbDelete(store: StoreName, key: string): Promise<undefined> {
  return run(store, "readwrite", (s) => s.delete(key));
}

export function idbClear(store: StoreName): Promise<undefined> {
  return run(store, "readwrite", (s) => s.clear());
}

/** Demande au navigateur de ne pas effacer ces données pour faire de la place. */
export function askPersistentStorage(): void {
  try {
    void navigator.storage?.persist?.();
  } catch {
    // Facultatif : certains navigateurs ne le proposent pas.
  }
}
