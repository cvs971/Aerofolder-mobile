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
  alerts: {
    /** Confie au PC les rappels à montrer en notifications Windows. */
    set: (enabled, reminders) => ipcRenderer.invoke("alerts:set", enabled === true, reminders),
    /** Clic sur une notification : fiche à ouvrir. Renvoie la fonction de désabonnement. */
    onOpen: (callback) => {
      const listener = (_event, target) => callback(target);
      ipcRenderer.on("alerts:open", listener);
      return () => ipcRenderer.removeListener("alerts:open", listener);
    },
  },
});
