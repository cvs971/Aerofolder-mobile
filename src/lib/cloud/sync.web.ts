import { read, write } from "@/lib/db";
import type { Snapshot } from "@/lib/db/repo";
import { MIN_RESTORABLE_SCHEMA, SCHEMA_VERSION } from "@/lib/db/schema";
import { readStoredBytes, writeStoredBytes } from "@/lib/files/store.web";
import { mark } from "@/lib/i18n/translate";
import { idbDelete, idbGet, idbPut } from "@/lib/web/idb";

import type { Drive } from "./drives.web";
import { mergeSnapshots, sameSnapshot } from "./merge";
import type { ProviderId } from "./oauth.web";

/**
 * Synchronisation du dossier entre appareils (PC, iPhone…) par le cloud :
 * - « dossier.json » : toutes les fiches, plus l'historique des écritures ;
 * - « fichiers/ » : le contenu des documents joints, déposé une fois par document.
 * Chaque appareil garde l'état commun de sa dernière synchronisation (IndexedDB), ce qui permet de savoir
 * qui a changé quoi (voir merge.ts). Si le cloud a été réécrit sans tenir compte de cet état (deux
 * appareils au même moment), la fusion devient une réunion : rien ne se perd.
 */

export const SYNC_DIR = "Synchronisation (ne pas modifier)";
const DATA = `${SYNC_DIR}/dossier.json`;
const blob = (storedName: string) => `${SYNC_DIR}/fichiers/${storedName}`;
const BASE_KEY = "synchro-base";

type RemoteData = { format: 1; schema: number; writeId: string; history: string[]; savedAt: string; snapshot: Snapshot };
type Base = { provider: ProviderId; writeId: string; snapshot: Snapshot };

export class SyncError extends Error {}

/** Le dossier a changé sur ce téléphone pendant la synchronisation : elle sera refaite. */
export class SyncRetry extends Error {}

function randomId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function loadBase(): Promise<Base | null> {
  try {
    const bytes = await idbGet("db", BASE_KEY);
    return bytes ? (JSON.parse(decoder.decode(bytes)) as Base) : null;
  } catch {
    return null;
  }
}

/** Oublie l'état commun (déconnexion, changement de cloud). */
export function forgetSyncBase(): Promise<unknown> {
  return idbDelete("db", BASE_KEY).catch(() => undefined);
}

function parseRemote(bytes: Uint8Array): RemoteData {
  let data: RemoteData;
  try {
    data = JSON.parse(decoder.decode(bytes)) as RemoteData;
  } catch {
    throw new SyncError(mark("Les données de synchronisation du cloud sont illisibles."));
  }
  if (data?.format !== 1 || !data.snapshot || !Array.isArray(data.history)) throw new SyncError(mark("Les données de synchronisation du cloud sont illisibles."));
  if (data.schema > SCHEMA_VERSION) throw new SyncError(mark("Un autre appareil utilise une version plus récente d'AeroFolder : mettez à jour cet appareil pour synchroniser."));
  if (data.schema < MIN_RESTORABLE_SCHEMA) throw new SyncError(mark("Les données de synchronisation du cloud sont illisibles."));
  return data;
}

export type SyncResult = { changedHere: boolean; received: number };

/**
 * Une synchronisation : lit le cloud, fusionne, enregistre ici ce qui vient d'ailleurs, puis dépose
 * dans le cloud ce qui vient d'ici. Les documents sont déposés avant les fiches qui les citent.
 */
export async function syncData(drive: Drive, provider: ProviderId, path: (p: string) => string, progress: (n: number, total: number) => void): Promise<SyncResult> {
  const remoteBytes = await drive.download(path(DATA));
  const remote = remoteBytes ? parseRemote(remoteBytes) : null;
  const base = await loadBase();
  const trusted = base && base.provider === provider && remote?.history.includes(base.writeId) ? base.snapshot : null;

  const local = read((r) => r.exportSnapshot());
  const merged = remote ? mergeSnapshots(trusted, local, remote.snapshot) : local;

  // Documents venus d'ailleurs : récupérés avant de toucher au dossier de cet appareil.
  const localNames = new Set(local.files.map((f) => f.stored_name));
  const incoming = merged.files.filter((f) => !localNames.has(f.stored_name));
  let received = 0;
  for (const [i, f] of incoming.entries()) {
    progress(i + 1, incoming.length);
    if (await readStoredBytes(f.stored_name)) continue;
    const bytes = await drive.download(path(blob(f.stored_name)));
    if (!bytes) continue; // retiré du cloud : la fiche reste, le document manque
    await writeStoredBytes(f.stored_name, bytes);
    received++;
  }

  // Documents d'ici que le cloud n'a pas encore.
  const remoteNames = new Set((remote?.snapshot.files ?? []).map((f) => f.stored_name));
  for (const f of merged.files) {
    if (remoteNames.has(f.stored_name) || !localNames.has(f.stored_name)) continue;
    const bytes = await readStoredBytes(f.stored_name);
    if (bytes) await drive.upload(path(blob(f.stored_name)), bytes, f.mime);
  }

  let changedHere = false;
  if (!sameSnapshot(merged, local)) {
    // Une modification faite pendant les envois serait écrasée : on recommencera.
    if (!sameSnapshot(read((r) => r.exportSnapshot()), local)) throw new SyncRetry();
    write((r) => r.importSnapshot(merged));
    changedHere = true;
    const keep = new Set(merged.files.map((f) => f.stored_name));
    for (const name of localNames) if (!keep.has(name)) await idbDelete("files", name).catch(() => undefined);
  }

  let writeId = remote?.writeId ?? "";
  if (!remote || !sameSnapshot(merged, remote.snapshot)) {
    writeId = randomId();
    const data: RemoteData = { format: 1, schema: SCHEMA_VERSION, writeId, history: [...(remote?.history ?? []), writeId].slice(-500), savedAt: new Date().toISOString(), snapshot: merged };
    await drive.upload(path(DATA), encoder.encode(JSON.stringify(data)), "application/json");
  }
  await idbPut("db", BASE_KEY, encoder.encode(JSON.stringify({ provider, writeId, snapshot: merged } satisfies Base)));
  return { changedHere, received };
}

/** Le cloud contient-il déjà un dossier synchronisé ? */
export async function hasSyncedData(drive: Drive, path: (p: string) => string): Promise<boolean> {
  return drive.exists(path(DATA));
}
