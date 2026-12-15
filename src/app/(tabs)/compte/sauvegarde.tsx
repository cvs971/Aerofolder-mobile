import { CloudDownload, CloudUpload, FolderSync, RefreshCw, Unlink } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Alert, Platform, StyleSheet, View } from "react-native";

import { CloudWebSection } from "@/components/cloud-web-section";
import { Button, confirmDestructive } from "@/components/dossier";
import { Notice } from "@/components/form";
import { AppText, Card, Screen, SectionTitle } from "@/components/ui";
import { BackupError } from "@/lib/backup/archive";
import { createBackupFile, lastBackupAt, pickBackup, restoreBackup, shareBackup } from "@/lib/backup";
import { chooseCloudFolder, CloudError, disconnectCloud, readFileBytes, syncCloud, useCloudStatus } from "@/lib/cloud";
import { read, useData } from "@/lib/db";
import { TABLES } from "@/lib/db/repo";
import { useFormat, useT } from "@/lib/i18n/locale";
import { colors, spacing } from "@/theme";

/**
 * Sauvegarde locale ou dans le cloud de l'utilisateur, sans compte AeroFolder :
 * le ZIP passe par le menu de partage du téléphone (« Enregistrer dans Fichiers » → iCloud Drive,
 * Google Drive, OneDrive…) et se restaure depuis le sélecteur de fichiers, qui donne accès aux mêmes clouds.
 */
export default function BackupScreen() {
  const t = useT();
  const fmt = useFormat();
  const [busy, setBusy] = useState<string | null>(null);
  const [lastBackup, setLastBackup] = useState(lastBackupAt);
  const empty = useData((r) => r.isEmpty());

  async function backup() {
    setBusy(t("Préparation de la sauvegarde…"));
    try {
      const result = await createBackupFile(t, fmt, readFileBytes);
      if (result.missingInCloud.length > 0) {
        Alert.alert(
          t("Archives du cloud non incluses"),
          t("Ces fichiers archivés ne sont que dans votre dossier cloud, inaccessible pour l'instant : ils ne sont pas dans cette sauvegarde. Reconnectez le dossier cloud, puis recommencez : {names}", { names: result.missingInCloud.join(", ") }),
        );
      }
      if (result.missing.length > 0) {
        Alert.alert(t("Fichiers introuvables"), t("Ces fichiers n'étaient plus sur le téléphone et ne sont pas dans la sauvegarde : {names}", { names: result.missing.join(", ") }));
      }
      setBusy(null);
      await shareBackup(result.file, t);
      setLastBackup(lastBackupAt());
    } catch (e) {
      Alert.alert(t("La sauvegarde n'a pas pu être créée."), e instanceof BackupError ? t(e.message) : undefined);
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    setBusy(t("Vérification de la sauvegarde…"));
    try {
      const backup = await pickBackup();
      setBusy(null);
      if (!backup) return;
      const records = TABLES.reduce((n, table) => n + backup.snapshot[table].length, 0);
      const current = read((r) => r.isEmpty());
      const apply = async () => {
        try {
          await restoreBackup(backup);
          Alert.alert(t("Dossier restauré"), t("{n} fiche(s) et {f} fichier(s) restaurés.", { n: records, f: backup.files.size }));
        } catch (e) {
          Alert.alert(t("La restauration a échoué. Votre dossier actuel n'a pas été modifié."), e instanceof Error ? t(e.message) : undefined);
        }
      };
      const summary = t("Sauvegarde du {date} : {n} fiche(s), {f} fichier(s).", {
        date: fmt.date(backup.exportedAt.slice(0, 10)) ?? backup.exportedAt,
        n: records,
        f: backup.files.size,
      });
      if (current) await apply();
      else
        confirmDestructive({
          title: t("Remplacer le dossier actuel ?"),
          message: `${summary}\n\n${t("Tout le contenu actuel de l'app sera remplacé par cette sauvegarde.")}`,
          confirm: t("Remplacer"),
          cancel: t("Annuler"),
          onConfirm: () => void apply(),
        });
    } catch (e) {
      Alert.alert(t("Cette sauvegarde ne peut pas être restaurée."), e instanceof BackupError ? t(e.message) : undefined);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen title={t("Sauvegarde et cloud")} back={t("Mon compte")}>
      <AppText variant="muted">
        {t("Votre dossier n'existe que sur ce téléphone. Une sauvegarde régulière dans votre cloud vous protège en cas de perte, de casse ou de changement de téléphone.")}
      </AppText>

      {Platform.OS === "web" ? <CloudWebSection /> : <CloudFolderSection />}

      <SectionTitle>{t("Sauvegarder")}</SectionTitle>
      <Card style={styles.card}>
        <AppText>{t("Un fichier ZIP avec tous vos documents rangés par rubrique, un récapitulatif PDF et les données pour restaurer l'app.")}</AppText>
        <AppText variant="small">
          {t("Dans le menu qui s'ouvre, choisissez « Enregistrer dans Fichiers » puis iCloud Drive, Google Drive ou OneDrive (ces apps doivent être installées), ou envoyez-le-vous par e-mail.")}
        </AppText>
        <Button label={t("Créer une sauvegarde")} icon={CloudUpload} onPress={busy || empty ? undefined : () => void backup()} variant={empty ? "secondary" : "primary"} />
        {empty ? <AppText variant="small">{t("Votre dossier est vide : rien à sauvegarder pour l'instant.")}</AppText> : null}
        <AppText variant="small">
          {lastBackup ? t("Dernière sauvegarde préparée le {date}.", { date: fmt.date(lastBackup.slice(0, 10)) ?? "" }) : t("Aucune sauvegarde préparée sur ce téléphone.")}
        </AppText>
      </Card>

      <SectionTitle>{t("Restaurer")}</SectionTitle>
      <Card style={styles.card}>
        <AppText>{t("Choisissez une sauvegarde AeroFolder sur ce téléphone ou dans votre cloud. Elle est entièrement vérifiée avant de remplacer quoi que ce soit.")}</AppText>
        <Button label={t("Restaurer une sauvegarde")} variant="secondary" icon={CloudDownload} onPress={busy ? undefined : () => void restore()} />
      </Card>

      <Notice>
        {t("La sauvegarde n'est pas chiffrée : elle contient vos documents en clair. Gardez-la dans un espace personnel protégé par un mot de passe.")}
      </Notice>

      {busy ? (
        <View style={styles.busy}>
          <ActivityIndicator color={colors.action} />
          <AppText variant="small">{busy}</AppText>
        </View>
      ) : null}
    </Screen>
  );
}

/** Dossier choisi dans le cloud, tenu à jour automatiquement. */
function CloudFolderSection() {
  const t = useT();
  const fmt = useFormat();
  const cloud = useCloudStatus();
  const s = cloud.settings;
  const inCloudOnly = useData((r) => r.allFiles().filter((f) => f.cloud_path).length);

  async function choose() {
    try {
      await chooseCloudFolder(t, fmt);
    } catch (e) {
      Alert.alert(t(e instanceof CloudError ? e.message : "Ce dossier ne peut pas être utilisé. Choisissez-en un autre."));
    }
  }

  function disconnect() {
    confirmDestructive({
      title: t("Arrêter la copie dans le cloud ?"),
      message: t("Les fichiers déjà copiés restent dans votre cloud. Les fichiers archivés reviennent d'abord sur le téléphone. L'app n'y copiera plus rien."),
      confirm: t("Arrêter"),
      cancel: t("Annuler"),
      onConfirm: () => {
        try {
          disconnectCloud(t);
        } catch (e) {
          Alert.alert(e instanceof CloudError ? e.message : t("Le dossier cloud n'est plus accessible. Reconnectez-le pour reprendre la copie."));
        }
      },
    });
  }

  return (
    <>
      <SectionTitle>{t("Dossier dans mon cloud")}</SectionTitle>
      <Card style={styles.card}>
        {!s ? (
          <>
            <AppText>
              {t("Choisissez un dossier dans votre cloud : l'app y crée « AeroFolder » avec un dossier par rubrique (Licence, Qualifications, Formations, Expérience, Autres documents), y copie vos fichiers et les tient à jour à chaque ajout.")}
            </AppText>
            <AppText variant="small">
              {Platform.OS === "ios"
                ? t("Dans le sélecteur, ouvrez iCloud Drive, OneDrive ou Google Drive (l'app du cloud doit être installée), puis choisissez ou créez un dossier.")
                : t("Dans le sélecteur, choisissez un dossier de votre cloud s'il apparaît (selon l'app du cloud, ce n'est pas toujours possible) ou un dossier du téléphone synchronisé.")}
            </AppText>
            <Button label={t("Choisir mon dossier cloud")} icon={FolderSync} onPress={() => void choose()} />
          </>
        ) : (
          <>
            <AppText variant="label">{t("Dossier : {name}", { name: s.name || t("dossier choisi") })}</AppText>
            <AppText variant="small">
              {cloud.running
                ? (cloud.progress ?? t("Mise à jour du dossier cloud…"))
                : s.lastSync
                  ? t("Dernière copie le {date} à {time}.", { date: fmt.date(s.lastSync.slice(0, 10)) ?? "", time: new Date(s.lastSync).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) })
                  : t("Aucune copie pour l'instant.")}
            </AppText>
            {inCloudOnly > 0 ? (
              <Notice>
                {t("{n} fichier(s) d'archives gardé(s) seulement dans le cloud.", { n: inCloudOnly })}{" "}
                {t("Ne supprimez pas, ne déplacez pas et ne renommez pas le dossier « AeroFolder » : ces fichiers n'existent plus que là.")}
              </Notice>
            ) : null}
            {cloud.error ? <Notice>{t(cloud.error)}</Notice> : null}
            {cloud.error ? (
              <Button label={t("Reconnecter le dossier")} icon={FolderSync} onPress={() => void choose()} />
            ) : (
              <Button label={t("Mettre à jour maintenant")} variant="secondary" icon={RefreshCw} onPress={cloud.running ? undefined : () => void syncCloud(t, fmt)} />
            )}
            <Button label={t("Changer de dossier")} variant="secondary" icon={FolderSync} onPress={cloud.running ? undefined : () => void choose()} />
            <Button label={t("Arrêter la copie")} variant="secondary" icon={Unlink} onPress={disconnect} />
            <AppText variant="small">
              {t("Les fichiers sont copiés quelques secondes après chaque modification. L'app n'efface jamais rien dans votre cloud.")}{" "}
              {t("Les fichiers des fiches archivées quittent le téléphone une fois leur copie vérifiée : ils s'ouvrent depuis le cloud et reviennent si vous restaurez la fiche.")}
              {Platform.OS === "ios" ? ` ${t("Sur iPhone, l'accès au dossier se perd à la fermeture de l'app : il suffira de le reconnecter.")}` : ""}
            </AppText>
          </>
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  busy: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
});
