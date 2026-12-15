import { mark } from "@/lib/i18n/translate";

import { AuthError, expireToken, type ProviderId } from "./oauth.web";

/**
 * Écriture dans Google Drive ou OneDrive (version web), par leurs API officielles.
 * - Google Drive : droit « drive.file », l'app ne voit que les fichiers qu'elle a créés.
 * - OneDrive : droit « dossier de l'app », fichiers rangés dans Applications/AeroFolder.
 * Rien n'est jamais effacé du cloud : un fichier existant au même chemin est remplacé par sa nouvelle version.
 */

export interface Drive {
  ensureFolder(path: string): Promise<void>;
  upload(path: string, bytes: Uint8Array, mime: string): Promise<void>;
  /** Contenu d'un fichier, ou null s'il n'existe pas. */
  download(path: string): Promise<Uint8Array | null>;
  exists(path: string): Promise<boolean>;
}

async function call(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers as Record<string, string>) } });
  if (res.status === 401) {
    expireToken();
    throw new AuthError(mark("Reconnectez votre cloud pour reprendre la copie."));
  }
  return res;
}

function split(path: string) {
  const i = path.lastIndexOf("/");
  return { parent: i < 0 ? "" : path.slice(0, i), name: path.slice(i + 1) };
}

// ——— Google Drive ———

const G_FILES = "https://www.googleapis.com/drive/v3/files";
const G_UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER_MIME = "application/vnd.google-apps.folder";

function googleDrive(token: string): Drive {
  const folderIds = new Map<string, string>([["", "root"]]);

  async function child(parentId: string, name: string, folder: boolean): Promise<string | null> {
    const q = `name = '${name.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}' and '${parentId}' in parents and trashed = false and mimeType ${folder ? "=" : "!="} '${FOLDER_MIME}'`;
    const res = await call(token, `${G_FILES}?${new URLSearchParams({ q, fields: "files(id)", pageSize: "1", spaces: "drive" })}`);
    if (!res.ok) throw new Error(`Google Drive ${res.status}`);
    const j = (await res.json()) as { files: { id: string }[] };
    return j.files[0]?.id ?? null;
  }

  async function folderId(path: string): Promise<string> {
    const known = folderIds.get(path);
    if (known) return known;
    const { parent, name } = split(path);
    const parentId = await folderId(parent);
    let id = await child(parentId, name, true);
    if (!id) {
      const res = await call(token, `${G_FILES}?fields=id`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] }),
      });
      if (!res.ok) throw new Error(`Google Drive ${res.status}`);
      id = ((await res.json()) as { id: string }).id;
    }
    folderIds.set(path, id);
    return id;
  }

  /** Dossier existant (sans le créer), ou null. */
  async function existingFolderId(path: string): Promise<string | null> {
    const known = folderIds.get(path);
    if (known) return known;
    const { parent, name } = split(path);
    const parentId = await existingFolderId(parent);
    const id = parentId ? await child(parentId, name, true) : null;
    if (id) folderIds.set(path, id);
    return id;
  }

  return {
    async ensureFolder(path) {
      await folderId(path);
    },
    async exists(path) {
      const { parent, name } = split(path);
      const parentId = await existingFolderId(parent);
      return parentId ? (await child(parentId, name, false)) !== null : false;
    },
    async download(path) {
      const { parent, name } = split(path);
      const parentId = await existingFolderId(parent);
      const id = parentId ? await child(parentId, name, false) : null;
      if (!id) return null;
      const res = await call(token, `${G_FILES}/${id}?alt=media`);
      if (!res.ok) throw new Error(`Google Drive ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
    async upload(path, bytes, mime) {
      const { parent, name } = split(path);
      const parentId = await folderId(parent);
      const existing = await child(parentId, name, false);
      // Envoi « reprenable » : convient à toutes les tailles (jusqu'à 15 Mo ici).
      const init = await call(token, existing ? `${G_UPLOAD}/${existing}?uploadType=resumable` : `${G_UPLOAD}?uploadType=resumable`, {
        method: existing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": mime },
        body: JSON.stringify(existing ? {} : { name, parents: [parentId], mimeType: mime }),
      });
      const location = init.ok ? init.headers.get("Location") : null;
      if (!location) throw new Error(`Google Drive ${init.status}`);
      const put = await fetch(location, { method: "PUT", headers: { "Content-Type": mime }, body: bytes as BlobPart });
      if (!put.ok) throw new Error(`Google Drive ${put.status}`);
    },
  };
}

// ——— OneDrive ———

const MS_ROOT = "https://graph.microsoft.com/v1.0/me/drive/special/approot";
const SIMPLE_MAX = 4 * 1024 * 1024;
const CHUNK = 10 * 320 * 1024; // multiple de 320 Kio, comme l'exige OneDrive

const itemUrl = (path: string) => (path ? `${MS_ROOT}:/${path.split("/").map(encodeURIComponent).join("/")}:` : MS_ROOT);

function oneDrive(token: string): Drive {
  const made = new Set<string>([""]);

  async function ensureFolder(path: string): Promise<void> {
    if (made.has(path)) return;
    const { parent, name } = split(path);
    await ensureFolder(parent);
    const res = await call(token, `${itemUrl(parent)}/children`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }),
    });
    // 409 : le dossier existe déjà, c'est ce qu'on voulait.
    if (!res.ok && res.status !== 409) throw new Error(`OneDrive ${res.status}`);
    made.add(path);
  }

  return {
    ensureFolder,
    async exists(path) {
      const res = await call(token, itemUrl(path));
      if (res.status === 404) return false;
      if (!res.ok) throw new Error(`OneDrive ${res.status}`);
      return true;
    },
    async download(path) {
      const res = await call(token, `${itemUrl(path)}/content`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`OneDrive ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
    async upload(path, bytes, mime) {
      await ensureFolder(split(path).parent);
      if (bytes.byteLength <= SIMPLE_MAX) {
        const res = await call(token, `${itemUrl(path)}/content`, { method: "PUT", headers: { "Content-Type": mime }, body: bytes as BlobPart });
        if (!res.ok) throw new Error(`OneDrive ${res.status}`);
        return;
      }
      const session = await call(token, `${itemUrl(path)}/createUploadSession`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "replace" } }),
      });
      if (!session.ok) throw new Error(`OneDrive ${session.status}`);
      const { uploadUrl } = (await session.json()) as { uploadUrl: string };
      for (let start = 0; start < bytes.byteLength; start += CHUNK) {
        const end = Math.min(start + CHUNK, bytes.byteLength);
        // L'adresse d'envoi porte déjà l'autorisation : pas d'en-tête Authorization ici.
        const res = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Range": `bytes ${start}-${end - 1}/${bytes.byteLength}` }, body: bytes.slice(start, end) as BlobPart });
        if (!res.ok) throw new Error(`OneDrive ${res.status}`);
      }
    },
  };
}

export function driveFor(provider: ProviderId, token: string): Drive {
  return provider === "google" ? googleDrive(token) : oneDrive(token);
}
