import { Directory, File, Paths } from "expo-file-system";
import Storage from "@/lib/kv";
import { useEffect, useState } from "react";
import { Alert } from "react-native";

import { backupLabels, summaryPdfBytes } from "@/lib/backup";
import { safeFileName } from "@/lib/backup/format";
import { read, useDataVersion, write } from "@/lib/db";
import type { StoredFile } from "@/lib/dossier/model";
import { openFile } from "@/lib/files/open";
import { storedFile } from "@/lib/files/store";
import type { Format } from "@/lib/i18n/format";
import { useLocale } from "@/lib/i18n/locale";
import { mark, type TFunction } from "@/lib/i18n/translate";

import { CLOUD_ROOT, cloudPlan, filesToBringBack, filesToCopy, filesToOffload, signature, type CopiedState } from "./plan";

/**
 * Dossier cloud de l'utilisateur, sans compte AeroFolder ni identifiants : il choisit une fois un dossier
 * avec le sélecteur du téléphone (iCloud Drive, OneDrive…), l'app y crée « AeroFolder/ » rangé par rubrique
 * et y recopie ses fichiers après chaque modification. Rien n'est jamais effacé du cloud.
 *
 * Archives : le fichier d'une fiche archivée quitte le téléphone une fois sa copie dans le cloud vérifiée
 * (relue identique, octet par octet) ; il est alors lu depuis le cloud à la demande, et revient sur le téléphone si la fiche
 * est restaurée. Tant que la copie n'est pas vérifiée, il reste sur le téléphone.
 *
 * Limite connue : sur iPhone, l'accès au dossier choisi ne dure que jusqu'à la fermeture de l'app.
 * Au lancement suivant, la copie échoue proprement et l'écran propose de reconnecter le dossier.
 */

const SETTINGS_KEY = "cloud";

type CloudSettings = { uri: string; name: string; lastSync: string | null; copied: CopiedState };
export type CloudStatus = { settings: CloudSettings | null; running: boolean; error: string | null; progress: string | null };

export class CloudError extends Error {}

function readSettings(): CloudSettings | null {
  try {
    const raw = Storage.getItemSync(SETTINGS_KEY);
    const v = raw ? (JSON.parse(raw) as Partial<CloudSettings>) : null;
    return v && typeof v.uri === "string" ? { uri: v.uri, name: String(v.name ?? ""), lastSync: v.lastSync ?? null, copied: v.copied ?? {} } : null;
  } catch {
    return null;
  }
}

function saveSettings(settings: CloudSettings | null) {
  if (settings) Storage.setItemSync(SETTINGS_KEY, JSON.stringify(settings));
  else Storage.removeItemSync(SETTINGS_KEY);
}

let status: CloudStatus = { settings: readSettings(), running: false, error: null, progress: null };
const listeners = new Set<() => void>();

function setStatus(patch: Partial<CloudStatus>) {
  status = { ...status, ...patch };
  if ("settings" in patch) saveSettings(status.settings);
  for (const l of listeners) l();
}

/** Version web seulement (jeton Google à renouveler avant l'affichage) ; rien à faire sur le téléphone. */
export function renewCloudAtStartup(): boolean {
  return false;
}

export function useCloudStatus(): CloudStatus {
  const [s, setS] = useState(status);
  useEffect(() => {
    const l = () => setS(status);
    listeners.add(l);
    l();
    return () => void listeners.delete(l);
  }, []);
  return s;
}

const key = (name: string) => name.normalize("NFC").toLowerCase();

/** iCloud Drive remplace un fichier non téléchargé sur le téléphone par « .nom.icloud ». */
const ICLOUD_PLACEHOLDER = /^\.(.+)\.icloud$/;

type Entry = { kind: "dir"; dir: Directory } | { kind: "file"; file: File } | { kind: "remote" };

/** Arborescence du cloud, lue au fur et à mesure (fonctionne avec les chemins iOS et les dossiers Android). */
class CloudTree {
  private readonly dirs = new Map<string, Directory>();
  private readonly entries = new Map<string, Map<string, Entry>>();

  constructor(root: Directory) {
    this.dirs.set("", root);
  }

  private split(path: string) {
    const i = path.lastIndexOf("/");
    return { parent: i < 0 ? "" : path.slice(0, i), name: path.slice(i + 1) };
  }

  private list(path: string): Map<string, Entry> {
    let m = this.entries.get(path);
    if (!m) {
      m = new Map();
      for (const e of this.dir(path).list()) {
        const remote = e instanceof File ? ICLOUD_PLACEHOLDER.exec(e.name) : null;
        if (remote) m.set(key(remote[1]!), { kind: "remote" });
        else m.set(key(e.name), e instanceof Directory ? { kind: "dir", dir: e } : { kind: "file", file: e });
      }
      this.entries.set(path, m);
    }
    return m;
  }

  private entry(path: string): Entry | undefined {
    const { parent, name } = this.split(path);
    return this.list(parent).get(key(name));
  }

  dir(path: string): Directory {
    const known = this.dirs.get(path);
    if (known) return known;
    const { parent, name } = this.split(path);
    const existing = this.entry(path);
    const d = existing?.kind === "dir" ? existing.dir : this.dir(parent).createDirectory(name);
    this.list(parent).set(key(name), { kind: "dir", dir: d });
    this.dirs.set(path, d);
    return d;
  }

  /** Présent dans le cloud, même s'il n'est pas téléchargé sur ce téléphone. */
  hasFile(path: string): boolean {
    const e = this.entry(path);
    return e?.kind === "file" || e?.kind === "remote";
  }

  /** Taille de la copie lisible sur ce téléphone, ou null. */
  size(path: string): number | null {
    const e = this.entry(path);
    return e?.kind === "file" ? (e.file.size ?? null) : null;
  }

  read(path: string): Uint8Array | null {
    const e = this.entry(path);
    return e?.kind === "file" ? e.file.bytesSync() : null;
  }

  write(path: string, bytes: Uint8Array, mime: string) {
    const { parent, name } = this.split(path);
    const existing = this.entry(path);
    // Remplacer plutôt que réécrire : sur Android, réécrire un fichier plus long peut laisser la fin de l'ancien contenu.
    if (existing?.kind === "file") existing.file.delete();
    const file = this.dir(parent).createFile(name, mime);
    file.write(bytes);
    this.list(parent).set(key(name), { kind: "file", file });
  }
}

const inRoot = (p: string) => `${CLOUD_ROOT}/${p}`;

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) if (a[i] !== b[i]) return false;
  return true;
}
const treeOf = (uri: string) => new CloudTree(new Directory(uri));
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Remet sur le téléphone un fichier qui n'était plus que dans le cloud. Renvoie false si c'est impossible pour l'instant. */
function bringBack(tree: CloudTree, f: { id: string; storedName: string; cloudPath: string | null }): boolean {
  if (!f.cloudPath) return true;
  const bytes = tree.read(inRoot(f.cloudPath));
  if (!bytes || bytes.byteLength === 0) return false;
  const target = storedFile(f.storedName);
  if (target.exists) target.delete();
  target.create();
  target.write(bytes);
  if (!sameBytes(target.bytesSync(), bytes)) return false;
  write((r) => r.setFileCloudPath(f.id, null));
  return true;
}

let again = false;

/** Met le dossier cloud à jour. Un appel pendant une copie en cours relance une copie juste après. */
export async function syncCloud(t: TFunction, fmt: Format): Promise<void> {
  const settings = status.settings;
  if (!settings) return;
  if (status.running) {
    again = true;
    return;
  }
  setStatus({ running: true, error: null, progress: null });
  try {
    const snapshot = read((r) => r.exportSnapshot());
    const labels = backupLabels(t);
    const plan = cloudPlan(snapshot, labels);
    const tree = treeOf(settings.uri);

    tree.dir(CLOUD_ROOT);
    for (const folder of plan.folders) tree.dir(inRoot(folder));

    // 1. Copie des fichiers présents sur le téléphone.
    const todo = filesToCopy(plan, settings.copied, (p) => tree.hasFile(inRoot(p)));
    const copied: CopiedState = {};
    for (const f of plan.files) if (settings.copied[f.path] === signature(f)) copied[f.path] = settings.copied[f.path]!;
    for (const [i, f] of todo.entries()) {
      setStatus({ progress: t("Copie de {n} sur {total}…", { n: i + 1, total: todo.length }) });
      const source = storedFile(f.storedName);
      if (!source.exists) continue; // fichier disparu du téléphone : rien à copier, rien d'inventé
      tree.write(inRoot(f.path), source.bytesSync(), f.mime);
      copied[f.path] = signature(f);
      await pause(); // laisse l'écran respirer entre deux fichiers
    }

    // 2. Archives : retirées du téléphone seulement si la copie du cloud est relue identique, octet par octet.
    const offloaded: { id: string; path: string }[] = [];
    for (const f of filesToOffload(plan)) {
      const local = storedFile(f.storedName);
      const size = local.exists ? local.size : 0;
      if (!size || copied[f.path] !== signature(f) || tree.size(inRoot(f.path)) !== size) continue;
      const remote = tree.read(inRoot(f.path));
      if (!remote || !sameBytes(remote, local.bytesSync())) continue;
      offloaded.push({ id: f.id, path: f.path });
      await pause();
    }
    if (offloaded.length > 0) {
      write((r) => {
        for (const o of offloaded) r.setFileCloudPath(o.id, o.path);
      });
      for (const f of plan.files) if (offloaded.some((o) => o.id === f.id)) storedFile(f.storedName).delete();
    }

    // 3. Fiches restaurées : leurs fichiers reviennent sur le téléphone (sinon, nouvel essai à la prochaine copie).
    for (const f of filesToBringBack(plan)) {
      try {
        bringBack(tree, f);
      } catch {
        // Fichier pas encore téléchargé depuis le cloud : il reste consultable à la demande.
      }
    }

    const now = new Date().toISOString();
    tree.write(inRoot(safeFileName(labels.summaryName, "recapitulatif.pdf")), await summaryPdfBytes(snapshot, labels, t, fmt, now), "application/pdf");

    // Le dossier a pu être changé ou déconnecté pendant la copie : on n'écrase pas ce nouveau choix.
    if (status.settings?.uri === settings.uri) setStatus({ settings: { ...status.settings, copied, lastSync: now } });
  } catch {
    setStatus({ error: mark("Le dossier cloud n'est plus accessible. Reconnectez-le pour reprendre la copie.") });
  } finally {
    setStatus({ running: false, progress: null });
  }
  if (again) {
    again = false;
    await syncCloud(t, fmt);
  }
}

/** Précision ajoutée aux confirmations de suppression quand un dossier cloud est utilisé. */
export function cloudDeleteNote(t: TFunction): string {
  return status.settings ? ` ${t("Les copies déjà faites dans votre dossier cloud y restent.")}` : "";
}

/** Copies temporaires (aperçus, envois, sauvegardes, fichiers choisis) : effacées à chaque lancement. */
export function purgeTemporaryFiles(): void {
  for (const name of ["apercu", "envoi", "sauvegardes", "DocumentPicker", "ImagePicker"]) {
    try {
      const dir = new Directory(Paths.cache, name);
      if (dir.exists) dir.delete();
    } catch {
      // Nettoyage seulement : un échec ne doit pas gêner le lancement.
    }
  }
}

/** Contenu d'un fichier du dossier : sur le téléphone, sinon dans le cloud (archives). Null si inaccessible. */
export function readFileBytes(f: Pick<StoredFile, "stored_name" | "cloud_path">): Uint8Array | null {
  const local = storedFile(f.stored_name);
  if (local.exists) return local.bytesSync();
  if (!f.cloud_path || !status.settings) return null;
  try {
    return treeOf(status.settings.uri).read(inRoot(f.cloud_path));
  } catch {
    return null;
  }
}

/** Copie temporaire d'un fichier du dossier sous son vrai nom (pour l'ouvrir ou le joindre). */
export function temporaryCopy(f: Pick<StoredFile, "stored_name" | "cloud_path" | "name">, folder: Directory): File | null {
  const bytes = readFileBytes(f);
  if (!bytes) return null;
  const target = new File(folder, safeFileName(f.name, f.stored_name));
  if (target.exists) target.delete();
  target.create();
  target.write(bytes);
  return target;
}

/** Ouvre un fichier du dossier dans le lecteur du téléphone, en le récupérant du cloud s'il est archivé. */
export async function openStoredFile(f: StoredFile, t: TFunction): Promise<void> {
  const local = storedFile(f.stored_name);
  if (local.exists) return openFile(local.uri, f.name, f.mime, t);
  const dir = new Directory(Paths.cache, "apercu");
  if (!dir.exists) dir.create({ intermediates: true });
  const copy = f.cloud_path ? temporaryCopy(f, dir) : null;
  if (!copy) {
    Alert.alert(
      f.cloud_path ? t("Fichier archivé dans le cloud") : t("Fichier introuvable"),
      f.cloud_path
        ? t("Reconnectez votre dossier cloud (Compte → Sauvegarde et cloud) pour l'ouvrir. S'il n'est pas encore téléchargé sur ce téléphone, ouvrez-le une fois dans l'app Fichiers.")
        : t("Il a peut-être été supprimé de ce téléphone."),
    );
    return;
  }
  await openFile(copy.uri, f.name, f.mime, t);
}

/** Ramène toutes les archives sur le téléphone ; renvoie le nombre de fichiers restés dans le cloud. */
function bringBackAll(uri: string): number {
  const files = read((r) => r.allFiles()).filter((f) => f.cloud_path);
  if (files.length === 0) return 0;
  let left = 0;
  let tree: CloudTree;
  try {
    tree = treeOf(uri);
  } catch {
    return files.length;
  }
  for (const f of files) {
    try {
      if (!bringBack(tree, { id: f.id, storedName: f.stored_name, cloudPath: f.cloud_path ?? null })) left++;
    } catch {
      left++;
    }
  }
  return left;
}

const KEEP_ARCHIVES = mark("{n} fichier(s) archivé(s) ne sont que dans le dossier cloud actuel et n'ont pas pu revenir sur le téléphone. Reconnectez ce dossier, puis réessayez.");

/** Sélecteur de dossier du téléphone ; renvoie false si l'utilisateur annule. */
export async function chooseCloudFolder(t: TFunction, fmt: Format): Promise<boolean> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch (e) {
    if (e instanceof Error && /cancel/i.test(e.message)) return false;
    throw new CloudError(mark("Ce dossier ne peut pas être utilisé. Choisissez-en un autre."));
  }
  const previous = status.settings;
  const same = previous?.uri === dir.uri;
  // Nouveau dossier : les archives de l'ancien reviennent d'abord sur le téléphone, sinon elles seraient perdues pour l'app.
  if (previous && !same) {
    const left = bringBackAll(previous.uri);
    if (left > 0) throw new CloudError(t(KEEP_ARCHIVES, { n: left }));
  }
  setStatus({ settings: { uri: dir.uri, name: dir.name, lastSync: same ? previous.lastSync : null, copied: same ? previous.copied : {} }, error: null });
  await syncCloud(t, fmt);
  return true;
}

/** Arrête la copie, après avoir ramené les archives sur le téléphone. Ce qui est dans le cloud y reste. */
export function disconnectCloud(t: TFunction) {
  const s = status.settings;
  if (!s) return;
  const left = bringBackAll(s.uri);
  if (left > 0) throw new CloudError(t(KEEP_ARCHIVES, { n: left }));
  setStatus({ settings: null, error: null });
}

/** Copie automatique : quelques secondes après chaque modification du dossier, si un dossier cloud est choisi. */
export function CloudSync() {
  const { t, fmt, locale } = useLocale();
  const version = useDataVersion();
  const { settings } = useCloudStatus();
  const uri = settings?.uri ?? null;

  useEffect(() => {
    if (!uri) return;
    const timer = setTimeout(() => void syncCloud(t, fmt), 3000);
    return () => clearTimeout(timer);
    // t et fmt suivent la langue (locale) : inutile de relancer à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, uri, locale]);

  return null;
}
