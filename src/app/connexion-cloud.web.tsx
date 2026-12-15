import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui";
import { cloudHasSyncedDossier, fetchCloudBackup, finishCloudLogin, markReconnectNeeded, restoreCloudBackup, syncCloud } from "@/lib/cloud/index.web";
import { SilentRenewFailed } from "@/lib/cloud/oauth.web";
import { read } from "@/lib/db";
import { TABLES } from "@/lib/db/repo";
import { useFormat, useT } from "@/lib/i18n/locale";
import { colors, spacing } from "@/theme";

/** Page interne où revenir : jamais une adresse extérieure. */
const safePath = (p: string | null | undefined): Href => (p && p.startsWith("/") && !p.startsWith("//") ? (p as Href) : "/");

const counts = () => read((r) => ({ records: TABLES.reduce((n, table) => n + r.list(table).length, 0), files: r.allFiles().length }));

/**
 * Retour de Google ou Microsoft après la connexion. Sur un appareil encore vide, le dossier synchronisé
 * des autres appareils arrive tout de suite : se connecter suffit pour le retrouver.
 */
export default function CloudLoginReturn() {
  const t = useT();
  const fmt = useFormat();
  const [message, setMessage] = useState(t("Connexion au cloud…"));

  useEffect(() => {
    void (async () => {
      try {
        const done = await finishCloudLogin();
        if (!done) return router.replace("/compte/sauvegarde");
        if (done.returnTo) return router.replace(safePath(done.returnTo)); // renouvellement discret
        if (!read((r) => r.isEmpty())) return router.replace("/compte/sauvegarde"); // la synchronisation fusionnera

        setMessage(t("Récupération de votre dossier…"));
        if (await cloudHasSyncedDossier().catch(() => false)) {
          await syncCloud(t, fmt);
          const c = counts();
          router.replace(c.records > 0 ? "/" : "/compte/sauvegarde");
          if (c.records > 0) Alert.alert(t("Dossier récupéré"), t("{n} fiche(s) et {f} fichier(s) restaurés.", { n: c.records, f: c.files }));
          return;
        }

        // Ancienne sauvegarde complète (d'avant la synchronisation) : proposée à la restauration.
        const backup = await fetchCloudBackup().catch(() => null);
        if (!backup) return router.replace("/compte/sauvegarde");
        const records = TABLES.reduce((n, table) => n + backup.snapshot[table].length, 0);
        Alert.alert(
          t("Votre dossier a été trouvé"),
          t("Sauvegarde du {date} : {n} fiche(s), {f} fichier(s).", { date: fmt.date(backup.exportedAt.slice(0, 10)) ?? backup.exportedAt, n: records, f: backup.files.size }),
          [
            { text: t("Pas maintenant"), style: "cancel", onPress: () => router.replace("/compte/sauvegarde") },
            {
              text: t("Récupérer mon dossier"),
              onPress: () =>
                void restoreCloudBackup(backup).then(
                  () => {
                    router.replace("/");
                    Alert.alert(t("Dossier restauré"), t("{n} fiche(s) et {f} fichier(s) restaurés.", { n: records, f: backup.files.size }));
                  },
                  () => {
                    router.replace("/compte/sauvegarde");
                    Alert.alert(t("La restauration a échoué. Votre dossier actuel n'a pas été modifié."));
                  },
                ),
            },
          ],
        );
      } catch (e) {
        if (e instanceof SilentRenewFailed) {
          markReconnectNeeded();
          return router.replace(safePath(e.returnTo));
        }
        router.replace("/compte/sauvegarde");
        Alert.alert(t("Connexion au cloud impossible"), e instanceof Error ? t(e.message) : undefined);
      }
    })();
  }, [t, fmt]);

  return (
    <View style={styles.box}>
      <ActivityIndicator color={colors.action} />
      <AppText variant="muted">{message}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, backgroundColor: colors.mist100 },
});
