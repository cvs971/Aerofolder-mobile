"use strict";
/**
 * AeroFolder pour Windows : la version web d'AeroFolder (dossier web/, construite par `npm run web`)
 * ouverte dans une fenêtre, avec trois services du PC :
 * - connexion Google par le navigateur du PC (Google refuse les fenêtres intégrées), jeton de
 *   renouvellement chiffré par Windows : la synchronisation continue sans se reconnecter ;
 * - ouverture des rappels (.ics) dans l'agenda du PC ;
 * - enregistrement des fichiers partagés (fenêtre « Enregistrer sous »).
 * Le dossier lui-même reste dans les données de la fenêtre (IndexedDB), comme sur l'iPhone.
 */
const { app, BrowserWindow, dialog, ipcMain, Menu, Notification, powerMonitor, safeStorage, session, shell, Tray } = require("electron");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

/** Adresse fixe : les données de la fenêtre (le dossier) sont liées à cette adresse. */
const PORT = 47615;
const ORIGIN = `http://localhost:${PORT}`;
// Nom distinct d'« AeroFolder PC » (projet principal) : sinon les deux programmes s'installent dans le
// même dossier et l'un remplace l'autre. Les données restent dans le dossier d'origine « AeroFolder ».
app.setName("AeroFolder Solo");
app.setPath("userData", path.join(app.getPath("appData"), "AeroFolder"));
const WEB_DIR = path.join(__dirname, "web");

// ——— Serveur local des pages (uniquement sur cet ordinateur) ———

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function serve(req, res) {
  // Seule la fenêtre d'AeroFolder s'adresse à ce serveur (protection contre le « DNS rebinding »).
  if (req.headers.host !== `localhost:${PORT}` || req.method !== "GET") {
    res.writeHead(403).end();
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, ORIGIN).pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const file = path.resolve(WEB_DIR, `.${pathname}`);
  const inside = file === WEB_DIR || file.startsWith(WEB_DIR + path.sep);
  const exists = inside && fs.existsSync(file) && fs.statSync(file).isFile();
  // Une adresse de page (sans extension) renvoie l'app, qui affiche l'écran voulu.
  const target = exists ? file : path.extname(pathname) === "" ? path.join(WEB_DIR, "index.html") : null;
  if (!target) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": TYPES[path.extname(target).toLowerCase()] ?? "application/octet-stream",
    "Cache-Control": target.includes(`${path.sep}_expo${path.sep}`) ? "public, max-age=31536000, immutable" : "no-cache",
    "X-Content-Type-Options": "nosniff",
  });
  fs.createReadStream(target).pipe(res);
}

function listen(host) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(serve);
    server.once("error", reject);
    server.listen(PORT, host, () => resolve(server));
  });
}

// ——— Connexion Google (application de bureau, code + PKCE, retour sur 127.0.0.1) ———

const GOOGLE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const TOKENS_FILE = () => path.join(app.getPath("userData"), "google.bin");

function googleConfig() {
  try {
    const c = JSON.parse(fs.readFileSync(path.join(__dirname, "google-desktop.json"), "utf8"));
    return c.clientId && c.clientSecret ? c : null;
  } catch {
    return null;
  }
}

const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

let tokens = null;

function readTokens() {
  if (tokens) return tokens;
  try {
    const raw = fs.readFileSync(TOKENS_FILE());
    tokens = JSON.parse(safeStorage.decryptString(raw));
  } catch {
    tokens = null;
  }
  return tokens;
}

function saveTokens(t) {
  tokens = t;
  try {
    if (!t) fs.rmSync(TOKENS_FILE(), { force: true });
    else if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(TOKENS_FILE(), safeStorage.encryptString(JSON.stringify(t)));
    // Sans chiffrement Windows disponible, le jeton reste en mémoire seulement (reconnexion au prochain lancement).
  } catch {
    // le jeton reste en mémoire
  }
}

async function tokenRequest(body) {
  const cfg = googleConfig();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...body }),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, json };
}

const PAGE = (title, text) =>
  `<!doctype html><html lang="fr"><meta charset="utf-8"><title>AeroFolder</title><body style="font-family:Segoe UI,sans-serif;background:#011c43;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center"><div><h1 style="font-size:24px">${title}</h1><p style="color:#c9d6ea">${text}</p></div></body></html>`;

let loginRunning = null;

/** Ouvre la page de connexion Google dans le navigateur du PC et attend le retour (5 minutes au plus). */
function googleLogin() {
  if (loginRunning) return loginRunning;
  const cfg = googleConfig();
  if (!cfg) return Promise.resolve(false);
  loginRunning = new Promise((resolve) => {
    const verifier = b64url(crypto.randomBytes(32));
    const challenge = b64url(crypto.createHash("sha256").update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));
    let redirectUri = "";
    const finish = (ok) => {
      clearTimeout(timer);
      server.close();
      loginRunning = null;
      focusWindow();
      resolve(ok);
    };
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      if (url.pathname !== "/" || url.searchParams.get("state") !== state) {
        res.writeHead(404).end();
        return;
      }
      const code = url.searchParams.get("code");
      if (!code) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(PAGE("Connexion annulée", "Vous pouvez fermer cet onglet et revenir à AeroFolder."));
        finish(false);
        return;
      }
      try {
        const { ok, json } = await tokenRequest({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirectUri });
        if (!ok || !json.access_token) throw new Error("refus");
        saveTokens({ access: json.access_token, expiresAt: Date.now() + (json.expires_in || 3600) * 1000, refresh: json.refresh_token || readTokens()?.refresh || null });
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(PAGE("Google Drive est connecté", "Vous pouvez fermer cet onglet et revenir à AeroFolder."));
        finish(true);
      } catch {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(PAGE("La connexion a échoué", "Revenez à AeroFolder et réessayez."));
        finish(false);
      }
    });
    const timer = setTimeout(() => finish(false), 5 * 60 * 1000);
    server.listen(0, "127.0.0.1", () => {
      redirectUri = `http://127.0.0.1:${server.address().port}`;
      const q = new URLSearchParams({
        client_id: cfg.clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: GOOGLE_SCOPE,
        code_challenge: challenge,
        code_challenge_method: "S256",
        state,
        access_type: "offline",
        prompt: "consent",
      });
      void shell.openExternal(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
    });
  });
  return loginRunning;
}

/** Jeton d'accès valide, renouvelé si besoin ; null s'il faut se reconnecter. Erreur si Internet manque. */
async function googleToken() {
  const t = readTokens();
  if (!t) return null;
  if (t.access && t.expiresAt - 60_000 > Date.now()) return t.access;
  if (!t.refresh || !googleConfig()) return null;
  const { ok, json } = await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh });
  if (!ok) {
    if (json.error === "invalid_grant") {
      saveTokens(null);
      return null;
    }
    throw new Error("Google indisponible");
  }
  saveTokens({ ...t, access: json.access_token, expiresAt: Date.now() + (json.expires_in || 3600) * 1000 });
  return json.access_token;
}

async function googleLogout() {
  const t = readTokens();
  saveTokens(null);
  if (t?.refresh) {
    await fetch(`https://oauth2.googleapis.com/revoke?${new URLSearchParams({ token: t.refresh })}`, { method: "POST" }).catch(() => undefined);
  }
}

// ——— Calendrier ———

async function openCalendar(ics, name) {
  if (typeof ics !== "string" || !ics.startsWith("BEGIN:VCALENDAR") || ics.length > 200_000) return;
  const safe = String(name || "AeroFolder").replace(/[^\p{L}\p{N} ._-]+/gu, " ").trim().slice(0, 60) || "AeroFolder";
  const file = path.join(os.tmpdir(), `AeroFolder - ${safe}.ics`);
  fs.writeFileSync(file, ics, "utf8");
  const error = await shell.openPath(file);
  if (error) {
    await dialog.showMessageBox(win, {
      type: "info",
      message: "Aucun agenda n'est installé pour ouvrir le fichier calendrier.",
      detail: `Le fichier a été enregistré ici :\n${file}\n\nVous pouvez l'importer dans Outlook ou Google Agenda.`,
    });
  }
}

// ——— Alertes d'échéance (notifications Windows) ———
//
// La page calcule les rappels (mêmes réglages que sur le téléphone) et les confie ici. Ils sont gardés
// sur le PC, chiffrés par Windows quand c'est possible, pour prévenir même quand la fenêtre est fermée :
// AeroFolder reste alors dans la zone de notification et se lance avec Windows (sans fenêtre).
// Un rappel manqué (PC éteint) est montré au démarrage suivant, tant que l'échéance n'est pas passée.

const ALERTS_FILE = () => path.join(app.getPath("userData"), "alertes.bin");
const HIDDEN_ARG = "--cache";

/** { enabled, reminders: [{ key, at, title, body, expiresAt, parentType, id }], shown: [key] } */
let alerts = { enabled: false, reminders: [], shown: [] };
let alertTimer = null;
let tray = null;
let quitting = false;

function readAlerts() {
  try {
    const raw = fs.readFileSync(ALERTS_FILE());
    const text = raw.subarray(0, 1).toString() === "{" ? raw.toString("utf8") : safeStorage.decryptString(raw);
    const v = JSON.parse(text);
    alerts = {
      enabled: v.enabled === true,
      reminders: Array.isArray(v.reminders) ? v.reminders : [],
      shown: Array.isArray(v.shown) ? v.shown : [],
      trayNoticeShown: v.trayNoticeShown === true,
    };
  } catch {
    alerts = { enabled: false, reminders: [], shown: [] };
  }
}

function writeAlerts() {
  try {
    const text = JSON.stringify(alerts);
    fs.writeFileSync(ALERTS_FILE(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : text);
  } catch {
    // gardé en mémoire
  }
}

const text = (v, max) => String(v ?? "").slice(0, max);

/** Reçoit les rappels calculés par la page (validés : la page ne peut rien glisser d'autre). */
function setAlerts(enabled, reminders) {
  const clean = (Array.isArray(reminders) ? reminders : []).slice(0, 500).flatMap((r) =>
    r && Number.isFinite(r.at) && Number.isFinite(r.expiresAt)
      ? [{ key: text(r.key, 200), at: r.at, expiresAt: r.expiresAt, title: text(r.title, 200), body: text(r.body, 500), parentType: text(r.parentType, 40), id: text(r.id, 100) }]
      : [],
  );
  const keys = new Set(clean.map((r) => r.key));
  alerts = { ...alerts, enabled: enabled === true, reminders: clean, shown: alerts.shown.filter((k) => keys.has(k)) };
  writeAlerts();
  applyBackground();
  checkAlerts();
}

function showReminder(r) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: r.title, body: r.body, icon: path.join(__dirname, "build", "icon.png") });
  n.on("click", () => {
    if (!win) createWindow();
    focusWindow();
    win?.webContents.send("alerts:open", { parentType: r.parentType, id: r.id });
  });
  n.show();
}

function checkAlerts() {
  if (!alerts.enabled) return;
  const now = Date.now();
  const shown = new Set(alerts.shown);
  const due = alerts.reminders.filter((r) => r.at <= now && !shown.has(r.key));
  if (due.length === 0) return;
  // Un seul rappel par échéance (le plus récent) si plusieurs ont été manqués ; rien pour une échéance passée.
  const latest = new Map();
  for (const r of due) {
    const k = `${r.parentType}:${r.id}`;
    if (!latest.has(k) || latest.get(k).at < r.at) latest.set(k, r);
  }
  for (const r of latest.values()) if (r.expiresAt >= now) showReminder(r);
  alerts.shown = [...shown, ...due.map((r) => r.key)];
  writeAlerts();
}

/** Alertes actives : icône dans la zone de notification et lancement avec Windows. */
function applyBackground() {
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: alerts.enabled, args: [HIDDEN_ARG] });
  if (alerts.enabled && !tray) {
    tray = new Tray(path.join(__dirname, "build", "icon.png"));
    tray.setToolTip("AeroFolder Solo : alertes d'échéance actives");
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Ouvrir AeroFolder Solo", click: () => (win ? focusWindow() : createWindow()) },
        { type: "separator" },
        { label: "Quitter AeroFolder Solo", click: () => ((quitting = true), app.quit()) },
      ]),
    );
    tray.on("click", () => (win ? focusWindow() : createWindow()));
  } else if (!alerts.enabled && tray) {
    tray.destroy();
    tray = null;
  }
}

// ——— Fenêtre ———

let win = null;

function focusWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function fromApp(event) {
  return typeof event.senderFrame?.url === "string" && event.senderFrame.url.startsWith(`${ORIGIN}/`);
}

function handle(channel, fn) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!fromApp(event)) throw new Error("refusé");
    return fn(...args);
  });
}

function createWindow() {
  if (win) return;
  win = new BrowserWindow({
    width: 1200,
    height: 860,
    minWidth: 380,
    minHeight: 560,
    title: "AeroFolder Solo",
    backgroundColor: "#011c43",
    icon: path.join(__dirname, "build", "icon.png"),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });

  // Toute adresse extérieure s'ouvre dans le navigateur du PC, jamais dans la fenêtre d'AeroFolder.
  win.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith(`${ORIGIN}/`)) return;
    event.preventDefault();
    if (url.startsWith("https://")) void shell.openExternal(url);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.on("closed", () => {
    win = null;
    // Alertes actives : AeroFolder continue dans la zone de notification (prévenu la première fois).
    if (alerts.enabled && !quitting && !alerts.trayNoticeShown && Notification.isSupported()) {
      alerts.trayNoticeShown = true;
      writeAlerts();
      new Notification({
        title: "AeroFolder reste actif",
        body: "Pour vous prévenir de vos échéances, AeroFolder reste dans la zone de notification, près de l'horloge. Clic droit sur son icône pour le quitter.",
      }).show();
    }
  });
  void win.loadURL(`${ORIGIN}/`);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", focusWindow);
  // Nom affiché sur les notifications Windows.
  app.setAppUserModelId("fr.aerofolder.desktop");
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    // Aucune autorisation (caméra, micro, position…) n'est accordée à la page.
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    try {
      await listen("127.0.0.1");
      await listen("::1").catch(() => undefined);
    } catch {
      dialog.showErrorBox("AeroFolder ne peut pas démarrer", `Le port ${PORT} de cet ordinateur est déjà utilisé par un autre programme.`);
      app.quit();
      return;
    }
    ipcMain.on("google:ready", (event) => {
      event.returnValue = fromApp(event) && googleConfig() !== null;
    });
    handle("google:login", googleLogin);
    handle("google:token", googleToken);
    handle("google:logout", googleLogout);
    handle("calendar:open", openCalendar);
    handle("alerts:set", setAlerts);
    readAlerts();
    applyBackground();
    checkAlerts();
    alertTimer = setInterval(checkAlerts, 60_000);
    // Mise en veille du PC : vérification dès le réveil.
    powerMonitor.on("resume", checkAlerts);
    // Lancé avec Windows : pas de fenêtre, seulement les alertes.
    if (!(process.argv.includes(HIDDEN_ARG) && alerts.enabled)) createWindow();
  });
  app.on("before-quit", () => {
    quitting = true;
    clearInterval(alertTimer);
  });
  app.on("window-all-closed", () => {
    if (!alerts.enabled || quitting) app.quit();
  });
}
