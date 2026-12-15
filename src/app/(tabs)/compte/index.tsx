import Constants from "expo-constants";
import type { Href } from "expo-router";
import { BellRing, Check, ChevronRight, CloudUpload, Languages, LockKeyhole, ShieldCheck, UserRound, type LucideIcon } from "lucide-react-native";
import { Platform, Pressable, StyleSheet } from "react-native";

import { AppText, Card, NeutralIcon, PressableLink, Row, Screen, SectionTitle } from "@/components/ui";
import { useAlertSettings } from "@/lib/alerts";
import { lastBackupAt } from "@/lib/backup";
import { LOCALE_LABELS, type LocalePreference } from "@/lib/i18n/config";
import { useLocale } from "@/lib/i18n/locale";
import { biometricName, useLockInfo } from "@/lib/lock";
import { fullName, useProfile } from "@/lib/profile";
import { colors } from "@/theme";

function LinkRow({ href, icon, title, detail, last }: { href: Href; icon: LucideIcon; title: string; detail: string; last?: boolean }) {
  return (
    <PressableLink href={href} style={({ pressed }) => pressed && styles.pressed}>
      <Row last={last} leading={<NeutralIcon icon={icon} />} title={title} detail={detail} trailing={<ChevronRight size={18} color={colors.mist300} />} />
    </PressableLink>
  );
}

export default function SettingsScreen() {
  const { preference, setPreference, t, fmt } = useLocale();
  const alerts = useAlertSettings();
  const profile = useProfile();
  const lastBackup = lastBackupAt();
  const lock = useLockInfo();
  const options: { value: LocalePreference; label: string }[] = [
    { value: "auto", label: t("Langue du téléphone") },
    { value: "fr", label: LOCALE_LABELS.fr },
    { value: "en", label: LOCALE_LABELS.en },
  ];

  return (
    <Screen title={t("Mon compte")} subtitle={t("Profil, rappels, sauvegarde et langue.")}>
      <SectionTitle>{t("Mon dossier")}</SectionTitle>
      <Card>
        <LinkRow href="/compte/profil" icon={UserRound} title={t("Profil")} detail={fullName(profile) || t("Prénom et nom, pour l'accueil et le récapitulatif PDF")} />
        <LinkRow
          href="/compte/rappels"
          icon={BellRing}
          title={t("Rappels d'échéance")}
          detail={alerts.enabled ? t("Activés, à {h} h", { h: alerts.hour }) : t("Désactivés")}
        />
        <LinkRow
          href="/compte/sauvegarde"
          icon={CloudUpload}
          title={t("Sauvegarde et cloud")}
          detail={lastBackup ? t("Dernière sauvegarde préparée le {date}", { date: fmt.dateShort(lastBackup) ?? "" }) : t("Aucune sauvegarde pour l'instant")}
        />
        {Platform.OS === "web" ? (
          <LinkRow
            href="/compte/securite"
            icon={LockKeyhole}
            title={t("Code et {name}", { name: biometricName() })}
            detail={lock.enabled ? (lock.faceId ? t("Verrouillé par {name} et code", { name: biometricName() }) : t("Verrouillé par code")) : t("Désactivé")}
          />
        ) : null}
        <LinkRow href="/compte/confidentialite" icon={ShieldCheck} title={t("Confidentialité")} detail={t("Vos données restent sur ce téléphone.")} last />
      </Card>

      <SectionTitle>{t("Langue")}</SectionTitle>
      <Card>
        {options.map((o, i) => {
          const selected = o.value === preference;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => setPreference(o.value)}
              style={({ pressed }) => pressed && styles.pressed}>
              <Row
                last={i === options.length - 1}
                leading={i === 0 ? <NeutralIcon icon={Languages} /> : undefined}
                title={o.label}
                titleStyle={i === 0 ? undefined : styles.indented}
                trailing={selected ? <Check size={20} color={colors.action} strokeWidth={2.6} /> : undefined}
              />
            </Pressable>
          );
        })}
      </Card>

      <AppText variant="small" style={styles.version}>
        {t("AeroFolder version {v}", { v: Constants.expoConfig?.version ?? "?" })}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  indented: { marginLeft: 52 },
  version: { textAlign: "center" },
});
