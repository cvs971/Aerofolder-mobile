import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";
import { Linking, StyleSheet } from "react-native";

import { Button } from "@/components/dossier";
import { FormSection, MultiChoiceField, Notice, SwitchField, ChoiceField } from "@/components/form";
import { AppText, Screen } from "@/components/ui";
import { notificationPermission, requestNotificationPermission, saveAlertSettings, useAlertSettings, type PermissionState } from "@/lib/alerts";
import { OFFSET_CHOICES, planReminders } from "@/lib/alerts/plan";
import { useData } from "@/lib/db";
import { useT } from "@/lib/i18n/locale";
import { spacing } from "@/theme";

const HOURS = [7, 8, 9, 12, 18, 20];

export default function RemindersScreen() {
  const t = useT();
  const settings = useAlertSettings();
  const deadlines = useData((r) => r.deadlines());
  const [permission, setPermission] = useState<PermissionState | null>(null);

  useEffect(() => {
    void notificationPermission().then(setPermission);
  }, []);

  // Nombre RÉEL de rappels programmés sur le téléphone (relu après la reprogrammation), pas une estimation.
  const [scheduled, setScheduled] = useState<number | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      Notifications.getAllScheduledNotificationsAsync()
        .then((list) => setScheduled(list.length))
        .catch(() => setScheduled(null));
    }, 1500);
    return () => clearTimeout(timer);
  }, [settings, deadlines.length, permission]);

  async function toggle(enabled: boolean) {
    if (enabled) {
      const state = await requestNotificationPermission();
      setPermission(state);
      if (state !== "granted") return; // pas de rappel annoncé sans autorisation réelle
    }
    saveAlertSettings({ ...settings, enabled });
  }

  const planned = planReminders(deadlines, settings).length;
  const offsetLabel = (d: number) => (d === 0 ? t("Le jour même") : d === 1 ? t("La veille") : t("{n} jours avant", { n: d }));

  return (
    <Screen title={t("Rappels d'échéance")} back={t("Mon compte")}>
      <AppText variant="muted">
        {t("Le téléphone vous prévient avant l'échéance de vos documents, même quand l'app est fermée. Les rappels sont programmés sur ce téléphone, sans serveur.")}
      </AppText>
      <FormSection>
        <SwitchField label={t("Activer les rappels")} value={settings.enabled && permission === "granted"} onChange={(v) => void toggle(v)} />
        {permission === "denied" ? (
          <>
            <Notice tone="warn">{t("Les notifications sont refusées pour AeroFolder. Autorisez-les dans les réglages du téléphone.")}</Notice>
            <Button label={t("Ouvrir les réglages du téléphone")} variant="secondary" onPress={() => void Linking.openSettings()} />
          </>
        ) : null}
      </FormSection>
      {settings.enabled ? (
        <FormSection title={t("Quand me prévenir")}>
          <MultiChoiceField
            label={t("Délais")}
            options={OFFSET_CHOICES.map((d) => ({ value: String(d), label: offsetLabel(d) }))}
            value={settings.offsets.map(String)}
            onChange={(v) => saveAlertSettings({ ...settings, offsets: v.map(Number).sort((a, b) => b - a) })}
          />
          <ChoiceField
            label={t("Heure du rappel")}
            options={HOURS.map((h) => ({ value: String(h), label: `${h} h` }))}
            value={String(settings.hour)}
            onChange={(h) => saveAlertSettings({ ...settings, hour: Number(h) })}
          />
          <SwitchField
            label={t("Texte discret")}
            value={settings.discreet}
            onChange={(discreet) => saveAlertSettings({ ...settings, discreet })}
            hint={t("Le rappel ne montre pas l'intitulé du document (par exemple votre numéro de licence) sur l'écran verrouillé.")}
          />
        </FormSection>
      ) : null}
      {settings.enabled && permission === "granted" ? (
        <AppText variant="small" style={styles.center}>
          {planned === 0
            ? t("Aucun rappel à venir : aucune échéance future dans votre dossier.")
            : scheduled === null
              ? t("Programmation des rappels…")
              : t("{n} rappel(s) programmé(s) sur ce téléphone.", { n: scheduled })}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: "center", marginTop: spacing.sm },
});
