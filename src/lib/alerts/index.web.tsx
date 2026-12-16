import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { recordHref } from "@/components/rubrics";
import { useData } from "@/lib/db";
import { desktop, type DesktopReminder } from "@/lib/desktop";
import { PARENT_TYPES, type ParentType } from "@/lib/dossier/constants";
import { fromIso } from "@/lib/dossier/dates";
import { useFormat, useLocale } from "@/lib/i18n/locale";
import Storage from "@/lib/kv";

import { parseSettings, planReminders, planSignature, type AlertSettings } from "./plan";

/**
 * Version web : un site ne peut pas programmer de notifications sur l'iPhone sans serveur.
 * Programme Windows : notifications Windows (voir AlertsSync).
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

/**
 * Programme Windows : les rappels sont confiés au PC, qui les montre en notifications Windows, même
 * fenêtre fermée. Un clic sur une notification ouvre la fiche concernée. Ailleurs (Safari) : rien.
 */
export function AlertsSync() {
  return desktop()?.alerts ? <DesktopAlertsSync /> : null;
}

function DesktopAlertsSync() {
  const { t, locale } = useLocale();
  const fmt = useFormat();
  const settings = useAlertSettings();
  const deadlines = useData((r) => r.deadlines());
  const plan = planReminders(deadlines, settings);
  const signature = `${settings.enabled ? 1 : 0}|${planSignature(plan, locale, settings.discreet)}`;
  const last = useRef<string | null>(null);

  useEffect(() => {
    const bridge = desktop()?.alerts;
    if (!bridge || last.current === signature) return;
    last.current = signature;
    const reminders: DesktopReminder[] = plan.map((p) => {
      const end = fromIso(p.deadline.expiresOn);
      end.setHours(23, 59, 59, 999);
      return {
        key: p.key,
        at: p.date.getTime(),
        expiresAt: end.getTime(),
        title: p.daysLeft === 0 ? t("Échéance aujourd'hui") : t("Échéance dans {n} jours", { n: p.daysLeft }),
        body: settings.discreet
          ? t("Un document de votre dossier arrive à échéance. Ouvrez AeroFolder pour le voir.")
          : t("{title} expire le {date}.", { title: p.deadline.title, date: fmt.date(p.deadline.expiresOn) ?? p.deadline.expiresOn }),
        parentType: p.deadline.parentType,
        id: p.deadline.id,
      };
    });
    bridge.set(settings.enabled, reminders).catch(() => {
      last.current = null; // nouvelle tentative au prochain changement
    });
  }, [signature, plan, t, fmt, settings.enabled, settings.discreet]);

  useEffect(
    () =>
      desktop()?.alerts?.onOpen((target) => {
        if (typeof target?.id === "string" && (PARENT_TYPES as readonly string[]).includes(target.parentType)) {
          router.push(recordHref(target.parentType as ParentType, target.id));
        }
      }),
    [],
  );

  return null;
}
