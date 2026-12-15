import { CloudDownload, CloudUpload, RefreshCw, Unlink } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Alert, StyleSheet } from "react-native";

import { BackupError } from "@/lib/backup/archive";
import { backupToCloud, CloudError, connectCloud, restoreCloudBackup, disconnectCloud, fetchCloudBackup, PROVIDER_NAMES, providerAvailable, syncCloud, useCloudStatus, type ProviderId } from "@/lib/cloud/index.web";
import { read } from "@/lib/db";
import { TABLES } from "@/lib/db/repo";
import { useFormat, useT } from "@/lib/i18n/locale";
import { colors, spacing } from "@/theme";

import { Button, confirmDestructive } from "./dossier";
import { Notice } from "./form";
import { AppText, Card, SectionTitle } from "./ui";

const PROVIDERS: ProviderId[] = ["google", "onedrive"];

/** Version web : synchronisation du dossier entre appareils par Google Drive ou OneDrive. */
export function CloudWebSection() {
  const t = useT();
  const fmt = useFormat();
  const cloud = useCloudStatus();
  const s = cloud.settings;
  const available = PROVIDERS.filter(providerAvailable);
  const [restoring, setRestoring] = useState(false);

  function backupNow() {
    if (read((r) => r.isEmpty())) {
      Alert.alert(t("Votre dossier est vide : rien à sauvegarder pour l'instant."));
      return;
    }
    void backupToCloud(t, fmt);
  }

  /** Restauration depuis la sauvegarde complète du cloud (nouveau téléphone, app supprimée…). */
  async function restore() {
    setRestoring(true);
    try {
      const backup = await fetchCloudBackup();
      if (!backup) {
        Alert.alert(t("Aucune sauvegarde dans le cloud"), t("Il n'y a pas encore de sauvegarde complète AeroFolder dans ce cloud."));
        return;
      }
      const records = TABLES.reduce((n, table) => n + backup.snapshot[table].length, 0);
      const apply = async () => {
        try {
          await restoreCloudBackup(backup);
          Alert.alert(t("Dossier restauré"), t("{n} fiche(s) et {f} fichier(s) restaurés.", { n: records, f: backup.files.size }));
        } catch (e) {
          Alert.alert(t("La restauration a échoué. Votre dossier actuel n'a pas été modifié."), e instanceof Error ? t(e.message) : undefined);
        }
      };
      const summary = t("Sauvegarde du {date} : {n} fiche(s), {f} fichier(s).", { date: fmt.date(backup.exportedAt.slice(0, 10)) ?? backup.exportedAt, n: records, f: backup.files.size });
      if (read((r) => r.isEmpty())) await apply();
      else
        confirmDestructive({
          title: t("Remplacer le dossier actuel ?"),
          message: `${summary}\n\n${t("Tout le contenu actuel sera remplacé par cette sauvegarde, sur tous vos appareils synchronisés.")}`,
          confirm: t("Remplacer"),
          cancel: t("Annuler"),
          onConfirm: () => void apply(),
        });
    } catch (e) {
      Alert.alert(t("Cette sauvegarde ne peut pas être restaurée."), e instanceof BackupError || e instanceof CloudError ? t(e.message) : undefined);
    } finally {
      setRestoring(false);
    }
  }

  if (available.length === 0) return null;

  function disconnect() {
    confirmDestructive({
      title: t("Arrêter la synchronisation ?"),
      message: t("Votre dossier reste sur cet appareil et dans votre cloud, mais ne sera plus mis à jour ici."),
      confirm: t("Arrêter"),
      cancel: t("Annuler"),
      onConfirm: () => disconnectCloud(t),
    });
  }

  return (
    <>
      <SectionTitle>{t("Dossier dans mon cloud")}</SectionTitle>
      <Card style={styles.card}>
        {!s ? (
          <>
            <AppText>
              {t("Connectez Google Drive ou OneDrive : votre dossier est le même sur tous vos appareils (iPhone, PC…), et il est rangé lisiblement dans un dossier « AeroFolder ».")}
            </AppText>
            <AppText variant="small">{t("Les fichiers vont directement de cet appareil à votre cloud, sans passer par un serveur. L'app n'a accès qu'à son propre dossier.")}</AppText>
            {available.map((p) => (
              <Button key={p} label={t("Connecter {name}", { name: PROVIDER_NAMES[p] })} icon={CloudUpload} onPress={() => void connectCloud(p)} />
            ))}
          </>
        ) : (
          <>
            <AppText variant="label">{t("Synchronisé avec {name}", { name: s.name })}</AppText>
            <AppText variant="small">
              {cloud.running
                ? (cloud.progress ?? t("Synchronisation…"))
                : s.lastData
                  ? t("Dernière synchronisation le {date} à {time}.", { date: fmt.date(s.lastData.slice(0, 10)) ?? "", time: new Date(s.lastData).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) })
                  : t("Aucune synchronisation pour l'instant.")}
            </AppText>
            {cloud.error ? <Notice>{t(cloud.error)}</Notice> : null}
            {cloud.error ? (
              <Button label={t("Reconnecter {name}", { name: s.name })} icon={RefreshCw} onPress={() => void connectCloud(s.uri)} />
            ) : (
              <Button label={t("Synchroniser maintenant")} variant="secondary" icon={RefreshCw} onPress={cloud.running ? undefined : () => void syncCloud(t, fmt)} />
            )}
            <AppText variant="small">
              {s.lastBackup
                ? t("Sauvegarde complète dans le cloud : {date} à {time}. Elle est refaite automatiquement après vos modifications (au plus tous les quarts d'heure).", {
                    date: fmt.date(s.lastBackup.slice(0, 10)) ?? "",
                    time: new Date(s.lastBackup).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
                  })
                : t("La sauvegarde complète sera déposée dans le cloud à la première copie.")}
            </AppText>
            {restoring ? (
              <ActivityIndicator color={colors.action} />
            ) : (
              <>
                <Button label={t("Sauvegarder maintenant dans {name}", { name: s.name })} variant="secondary" icon={CloudUpload} onPress={cloud.running ? undefined : backupNow} />
                <Button label={t("Restaurer depuis {name}", { name: s.name })} variant="secondary" icon={CloudDownload} onPress={cloud.running ? undefined : () => void restore()} />
              </>
            )}
            <Button label={t("Arrêter la synchronisation")} variant="secondary" icon={Unlink} onPress={disconnect} />
            <AppText variant="small">
              {s.uri === "onedrive"
                ? t("Vos fichiers sont dans OneDrive, dossier Applications › AeroFolder. Les modifications partent quelques secondes après avoir été faites, et celles de vos autres appareils arrivent à l'ouverture puis toutes les 2 minutes.")
                : t("Vos fichiers sont dans Google Drive, dossier AeroFolder. Les modifications partent quelques secondes après avoir été faites, et celles de vos autres appareils arrivent à l'ouverture puis toutes les 2 minutes.")}
            </AppText>
          </>
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
});
