"use strict";
/** Services du PC offerts à la page d'AeroFolder (voir src/lib/desktop.ts). Rien d'autre n'est exposé. */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("aerofolderDesktop", {
  platform: "windows",
  google: {
    /** Identifiants Google du programme présents (google-desktop.json). */
    ready: ipcRenderer.sendSync("google:ready") === true,
    login: () => ipcRenderer.invoke("google:login"),
    token: () => ipcRenderer.invoke("google:token"),
    logout: () => ipcRenderer.invoke("google:logout"),
  },
  openCalendar: (ics, name) => ipcRenderer.invoke("calendar:open", String(ics), String(name)),
});
