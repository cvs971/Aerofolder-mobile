import { useEffect, useState } from "react";

import Storage from "@/lib/kv";

import { parseSettings, type AlertSettings } from "./plan";

/**
 * Version web : un site ne peut pas programmer de notifications sur l'iPhone sans serveur.
 * Les rappels passent par le Calendrier du téléphone (Compte → Rappels d'échéance) ; on garde ici
 * les mêmes réglages que sur le téléphone (délais, heure).
 */

const SETTINGS_KEY = "rappels";

export function readAlertSettings(): AlertSettings {
  try {
    return parseSettings(Storage.getItemSync(SETTINGS_KEY));
  } catch {
    return parseSettings(null);
  }
}

const listeners = new Set<() => void>();

export function saveAlertSettings(settings: AlertSettings): void {
  Storage.setItemSync(SETTINGS_KEY, JSON.stringify(settings));
  for (const l of listeners) l();
}

export function useAlertSettings(): AlertSettings {
  const [settings, setSettings] = useState(readAlertSettings);
  useEffect(() => {
    const l = () => setSettings(readAlertSettings());
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return settings;
}

export type PermissionState = "granted" | "denied" | "undetermined";

export async function notificationPermission(): Promise<PermissionState> {
  return "denied";
}

export async function requestNotificationPermission(): Promise<PermissionState> {
  return "denied";
}

export function AlertsSync() {
  return null;
}
