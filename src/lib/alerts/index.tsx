import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { router } from "expo-router";
import Storage from "expo-sqlite/kv-store";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import { recordHref } from "@/components/rubrics";
import { PARENT_TYPES, type ParentType } from "@/lib/dossier/constants";
import { useData } from "@/lib/db";
import { useFormat, useLocale } from "@/lib/i18n/locale";

import { parseSettings, planReminders, planSignature, type AlertSettings } from "./plan";

const SETTINGS_KEY = "rappels";
const CHANNEL = "echeances";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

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
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? "granted" : p.canAskAgain ? "undetermined" : "denied";
}

/** Demande l'autorisation ; renvoie l'état réel après la réponse de l'utilisateur. */
export async function requestNotificationPermission(): Promise<PermissionState> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: "Échéances", importance: AndroidImportance.DEFAULT });
  }
  const p = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: false, allowBadge: false } });
  return p.granted ? "granted" : p.canAskAgain ? "undetermined" : "denied";
}

/**
 * Tient les notifications programmées à jour avec le dossier : après chaque modification, changement
 * de réglage ou de langue, l'ensemble est reprogrammé (seulement si quelque chose a changé).
 * Un appui sur une notification ouvre la fiche concernée.
 */
export function AlertsSync() {
  const { t, locale } = useLocale();
  const fmt = useFormat();
  const settings = useAlertSettings();
  const deadlines = useData((r) => r.deadlines());
  const plan = planReminders(deadlines, settings);
  const signature = planSignature(plan, locale, settings.discreet);
  const last = useRef<string | null>(null);
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (last.current === signature) return;
    last.current = signature;
    void (async () => {
      try {
        await Notifications.cancelAllScheduledNotificationsAsync();
        if (plan.length === 0 || (await notificationPermission()) !== "granted") return;
        if (Platform.OS === "android") {
          await Notifications.setNotificationChannelAsync(CHANNEL, { name: t("Échéances"), importance: AndroidImportance.DEFAULT });
        }
        for (const p of plan) {
          await Notifications.scheduleNotificationAsync({
            identifier: p.key,
            content: {
              title: p.daysLeft === 0 ? t("Échéance aujourd'hui") : t("Échéance dans {n} jours", { n: p.daysLeft }),
              // Mode discret : rien sur l'écran verrouillé ne dit de quel document il s'agit.
              body: settings.discreet
                ? t("Un document de votre dossier arrive à échéance. Ouvrez AeroFolder pour le voir.")
                : t("{title} expire le {date}.", { title: p.deadline.title, date: fmt.date(p.deadline.expiresOn) ?? p.deadline.expiresOn }),
              data: { parentType: p.deadline.parentType, id: p.deadline.id },
            },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.date, channelId: CHANNEL },
          });
        }
      } catch {
        last.current = null; // nouvelle tentative au prochain changement
      }
    })();
  }, [signature, plan, t, fmt, settings.discreet]);

  useEffect(() => {
    const data = response?.notification.request.content.data as { parentType?: string; id?: string } | undefined;
    if (data?.id && (PARENT_TYPES as readonly string[]).includes(data.parentType ?? "")) {
      router.push(recordHref(data.parentType as ParentType, data.id));
    }
  }, [response]);

  return null;
}
