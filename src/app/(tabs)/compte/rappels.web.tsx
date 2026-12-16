import { CalendarCheck, CalendarPlus } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/dossier";
import { ChoiceField, FormSection, MultiChoiceField, Notice, SwitchField } from "@/components/form";
import { AppText, Card, Screen, SectionTitle } from "@/components/ui";
import { desktop } from "@/lib/desktop";
import { saveAlertSettings, useAlertSettings } from "@/lib/alerts";
import { buildIcs, MAX_ALARMS } from "@/lib/alerts/ics";
import { OFFSET_CHOICES } from "@/lib/alerts/plan";
import type { Deadline } from "@/lib/db/repo";
import { useData } from "@/lib/db";
import { daysUntil, todayIso } from "@/lib/dossier/status";
import { useFormat, useT } from "@/lib/i18n/locale";
import Storage from "@/lib/kv";
import { colors, spacing } from "@/theme";

const HOURS = [7, 8, 9, 12, 18, 20];

/** Ouverte depuis l'icône de l'écran d'accueil (plein écran, sans Safari autour). */
function isStandalone(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

/** iPhone ou iPad (l'iPad se présente comme un Mac, mais tactile). */
function isIos(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/**
 * Échéances que l'utilisateur a confirmé avoir ajoutées au calendrier de cet appareil, avec la date
 * d'échéance ajoutée : si elle change (renouvellement), l'échéance redevient « à ajouter ».
 * L'app ne peut pas lire le Calendrier : seule la confirmation de l'utilisateur compte.
 */
const ADDS_KEY = "calendrier-ajouts";
type CalendarAdds = Record<string, { expiresOn: string; on: string }>;

function readAdds(): CalendarAdds {
  try {
    const v: unknown = JSON.parse(Storage.getItemSync(ADDS_KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as CalendarAdds) : {};
  } catch {
    return {};
  }
}

const keyOf = (d: Deadline) => `${d.parentType}:${d.id}`;

/** Nom de fichier sans caractères gênants. */
function fileName(name: string): string {
  return name.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 60) || "AeroFolder";
}

/**
 * Version web : les rappels passent par le Calendrier de l'iPhone. Chaque échéance devient un événement
 * avec ses alarmes ; c'est le téléphone qui prévient, même si AeroFolder n'est jamais ouvert.
 */
export default function RemindersScreen() {
  const t = useT();
  const fmt = useFormat();
  const settings = useAlertSettings();
  const deadlines = useData((r) => r.deadlines()).filter((d) => daysUntil(d.expiresOn) >= 0);
  // Programme Windows : notifications Windows, sans la limite de deux alertes du Calendrier de l'iPhone.
  const pcAlerts = desktop()?.alerts !== undefined;
  const calendarOffsets = settings.offsets.slice(0, MAX_ALARMS);
  const offsets = pcAlerts ? settings.offsets : calendarOffsets;
  const [safariHint, setSafariHint] = useState(false);
  const [adds, setAdds] = useState(readAdds);
  /** Échéances envoyées au calendrier, en attente de la confirmation de l'utilisateur. */
  const [toConfirm, setToConfirm] = useState<Deadline[] | null>(null);
  const [justAdded, setJustAdded] = useState<number | null>(null);
  const sent = useRef<Deadline[] | null>(null);
  const away = useRef(false);

  const inCalendar = (d: Deadline) => adds[keyOf(d)]?.expiresOn === d.expiresOn;
  const missing = deadlines.filter((d) => !inCalendar(d));

  // Retour dans AeroFolder après Safari ou l'agenda : on demande si l'ajout a bien eu lieu.
  useEffect(() => {
    const leave = () => {
      if (sent.current) away.current = true;
    };
    const back = () => {
      if (document.visibilityState !== "visible" || !away.current || !sent.current) return;
      setToConfirm(sent.current);
      sent.current = null;
      away.current = false;
    };
    const visibility = () => (document.visibilityState === "hidden" ? leave() : back());
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("blur", leave);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", back);
    };
  }, []);

  function confirmAdded(list: Deadline[]) {
    const next = { ...readAdds() };
    const on = todayIso();
    for (const d of list) next[keyOf(d)] = { expiresOn: d.expiresOn, on };
    // On ne garde que les échéances encore dans le dossier.
    const live = new Set(deadlines.map(keyOf));
    for (const k of Object.keys(next)) if (!live.has(k)) delete next[k];
    Storage.setItemSync(ADDS_KEY, JSON.stringify(next));
    setAdds(next);
    setToConfirm(null);
    setJustAdded(list.length);
  }

  const offsetLabel = (d: number) => (d === 0 ? t("Le jour même") : d === 1 ? t("La veille") : t("{n} jours avant", { n: d }));

  function chooseOffsets(next: string[]) {
    const values = next.map(Number);
    if (pcAlerts) {
      saveAlertSettings({ ...settings, offsets: [...values].sort((a, b) => b - a) });
      return;
    }
    const added = values.filter((v) => !offsets.includes(v));
    const kept = offsets.filter((v) => values.includes(v));
    // Deux alarmes au plus : la plus ancienne choisie laisse sa place à la nouvelle.
    const result = [...kept, ...added].slice(-MAX_ALARMS).sort((a, b) => b - a);
    saveAlertSettings({ ...settings, offsets: result });
  }

  function addToCalendar(list: Deadline[]) {
    if (list.length === 0) return;
    sent.current = list;
    away.current = false;
    setToConfirm(null);
    setJustAdded(null);
    const ics = buildIcs(list, {
      offsets: calendarOffsets,
      hour: settings.hour,
      title: (d) => (settings.discreet ? t("Échéance AeroFolder") : t("Échéance : {title}", { title: d.title })),
      description: (d) =>
        settings.discreet
          ? t("Un document de votre dossier arrive à échéance. Ouvrez AeroFolder pour le voir.")
          : t("{title} expire le {date}.", { title: d.title, date: fmt.date(d.expiresOn) ?? d.expiresOn }),
    });
    const calendarName = list.length === 1 ? list[0]!.title : "AeroFolder";
    const bridge = desktop();
    if (bridge) {
      // Programme Windows : le fichier s'ouvre directement dans l'agenda du PC.
      // Avec les notifications Windows, l'interrupteur ci-dessous reste seul à les activer.
      void bridge.openCalendar(ics, calendarName);
      if (!pcAlerts && !settings.enabled) saveAlertSettings({ ...settings, offsets, enabled: true });
      return;
    }
    if (!settings.enabled) saveAlertSettings({ ...settings, offsets, enabled: true });
    // App ajoutée à l'écran d'accueil de l'iPhone : sa vue ne sait pas afficher un fichier calendrier
    // (page blanche) et le menu de partage d'iOS ne propose pas le Calendrier pour un .ics.
    // On ouvre donc Safari lui-même (adresse « x-safari-https », iOS 17 et plus) sur une page relais.
    // Les données sont après le « # » : elles ne sont jamais envoyées au serveur avec cette adresse ;
    // la page relais les reposte aussitôt, comme le fait Safari dans le cas normal ci-dessous.
    if (isStandalone()) {
      if (isIos()) {
        const hash = new URLSearchParams({ nom: fileName(calendarName), ics }).toString();
        setSafariHint(false);
        window.location.assign(`x-safari-https://${window.location.host}/api/calendrier#${hash}`);
        // Toujours là au bout de deux secondes : Safari ne s'est pas ouvert (iOS trop ancien).
        window.setTimeout(() => {
          if (document.visibilityState === "visible") {
            sent.current = null;
            setSafariHint(true);
          }
        }, 2000);
        return;
      }
      // Android : le fichier est téléchargé, puis ouvert avec l'agenda.
      postIcs(ics, calendarName, true);
      return;
    }
    // Safari : nouvel onglet, qui reçoit le fichier calendrier et propose de l'ajouter.
    postIcs(ics, calendarName, false);
  }

  function postIcs(ics: string, calendarName: string, attachment: boolean) {
    const form = document.createElement("form");
    form.method = "POST";
    form.action = "/api/calendrier";
    form.target = "_blank";
    for (const [name, value] of [
      ["ics", ics],
      ["nom", calendarName],
      ...(attachment ? ([["fichier", "1"]] as const) : []),
    ] as const) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
    form.remove();
  }

  return (
    <Screen title={t("Rappels d'échéance")} back={t("Mon compte")}>
      <AppText variant="muted">
        {pcAlerts
          ? t("AeroFolder vous prévient par une notification Windows avant chaque date d'expiration. Fenêtre fermée, il reste dans la zone de notification (près de l'horloge) et se lance avec Windows ; un rappel manqué, PC éteint, s'affiche au démarrage suivant.")
          : t("Ajoutez vos échéances au Calendrier de l'iPhone : il vous prévient avant chaque date d'expiration, même si AeroFolder reste fermé. Le fichier calendrier passe un instant par le site pour être ouvert par Safari, sans y être enregistré ; activez « Texte discret » pour qu'il ne contienne pas l'intitulé de vos documents.")}
      </AppText>

      <FormSection title={t("Quand me prévenir")}>
        {pcAlerts ? (
          <SwitchField
            label={t("Notifications Windows")}
            value={settings.enabled}
            onChange={(enabled) => saveAlertSettings({ ...settings, enabled })}
            hint={t("Désactivées, AeroFolder se ferme avec sa fenêtre et ne se lance plus avec Windows.")}
          />
        ) : null}
        <MultiChoiceField
          label={pcAlerts ? t("Délais") : t("Délais (2 au maximum)")}
          options={OFFSET_CHOICES.map((d) => ({ value: String(d), label: offsetLabel(d) }))}
          value={offsets.map(String)}
          onChange={chooseOffsets}
          hint={pcAlerts ? undefined : t("Le Calendrier de l'iPhone garde au plus deux alertes par événement.")}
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

      {deadlines.length === 0 ? (
        <Notice>{t("Aucun rappel à venir : aucune échéance future dans votre dossier.")}</Notice>
      ) : (
        <>
          {toConfirm ? (
            <Card style={styles.confirm}>
              <AppText variant="label">
                {toConfirm.length === 1
                  ? t("L'échéance a-t-elle bien été ajoutée au calendrier ?")
                  : t("Vos {n} échéances ont-elles bien été ajoutées au calendrier ?", { n: toConfirm.length })}
              </AppText>
              <View style={styles.confirmButtons}>
                <Button label={t("Oui, c'est ajouté")} icon={CalendarCheck} onPress={() => confirmAdded(toConfirm)} />
                <Button label={t("Non")} variant="secondary" onPress={() => setToConfirm(null)} />
              </View>
            </Card>
          ) : null}
          {justAdded !== null ? (
            <View style={styles.okBox}>
              <CalendarCheck size={18} color={colors.ok700} />
              <AppText variant="small" style={styles.okText}>
                {justAdded === 1 ? t("Échéance enregistrée comme ajoutée au calendrier.") : t("{n} échéances enregistrées comme ajoutées au calendrier.", { n: justAdded })}
              </AppText>
            </View>
          ) : null}
          {missing.length === 0 ? (
            <View style={styles.okBox}>
              <CalendarCheck size={18} color={colors.ok700} />
              <AppText variant="small" style={styles.okText}>
                {t("Toutes vos échéances à venir sont dans le calendrier.")}
              </AppText>
            </View>
          ) : (
            <Button
              label={
                missing.length === deadlines.length
                  ? t("Ajouter mes {n} échéances au calendrier", { n: deadlines.length })
                  : t("Ajouter les {n} échéances manquantes", { n: missing.length })
              }
              icon={CalendarPlus}
              onPress={offsets.length > 0 ? () => addToCalendar(missing) : undefined}
              variant={offsets.length > 0 ? "primary" : "secondary"}
            />
          )}
          <AppText variant="small">
            {desktop()
              ? t("Vous pouvez aussi ajouter vos échéances à l'agenda du PC (Outlook, Calendrier…), avec les deux premiers délais choisis.")
              : t("Safari ouvre le fichier calendrier : touchez « Tout ajouter », puis revenez à AeroFolder. Après le renouvellement d'un document, ajoutez sa nouvelle date et supprimez l'ancien événement du Calendrier.")}
          </AppText>
          {safariHint ? (
            <Notice tone="warn">
              {t("Safari ne s'est pas ouvert : l'ajout au calendrier demande iOS 17 ou plus récent. Mettez l'iPhone à jour (Réglages → Général → Mise à jour logicielle), puis réessayez.")}
            </Notice>
          ) : null}

          <SectionTitle>{t("Échéances à venir")}</SectionTitle>
          <Card style={styles.card}>
            {deadlines.map((d, i) => (
              <View key={`${d.parentType}:${d.id}`} style={[styles.row, i > 0 && styles.divider]}>
                <View style={styles.flex}>
                  <AppText variant="label" numberOfLines={2}>
                    {d.title}
                  </AppText>
                  <AppText variant="small">{t("Expire le {date}", { date: fmt.date(d.expiresOn) ?? d.expiresOn })}</AppText>
                  {inCalendar(d) ? (
                    <AppText variant="small" style={styles.okText}>
                      {t("✓ Dans le calendrier (ajoutée le {date})", { date: fmt.date(adds[keyOf(d)]!.on) ?? adds[keyOf(d)]!.on })}
                    </AppText>
                  ) : adds[keyOf(d)] ? (
                    <AppText variant="small" style={styles.warnText}>
                      {t("Date changée depuis l'ajout : ajoutez la nouvelle et supprimez l'ancien événement du calendrier.")}
                    </AppText>
                  ) : (
                    <AppText variant="small" style={styles.warnText}>
                      {t("Pas encore dans le calendrier")}
                    </AppText>
                  )}
                </View>
                <Button
                  label={inCalendar(d) ? t("Rajouter") : t("Ajouter")}
                  variant="secondary"
                  icon={inCalendar(d) ? CalendarCheck : CalendarPlus}
                  onPress={offsets.length > 0 ? () => addToCalendar([d]) : undefined}
                />
              </View>
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  card: { gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#dfe6f1" },
  confirm: { gap: spacing.md, borderWidth: 1, borderColor: colors.ok700 },
  confirmButtons: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  okBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.ok100, borderRadius: 12, padding: spacing.md },
  okText: { color: colors.ok700, flexShrink: 1 },
  warnText: { color: colors.watch700 },
});
