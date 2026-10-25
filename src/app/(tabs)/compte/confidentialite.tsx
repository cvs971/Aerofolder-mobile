import { StyleSheet, View } from "react-native";

import { AppText, Card, Screen } from "@/components/ui";
import { useT } from "@/lib/i18n/locale";
import { mark } from "@/lib/i18n/translate";
import { spacing } from "@/theme";

/** Politique de confidentialité, affichée dans l'app (la même que celle des fiches App Store et Play Store). */
const SECTIONS: [string, string][] = [
  [
    mark("Vos données restent sur votre téléphone"),
    mark("AeroFolder n'a pas de serveur et ne demande aucun compte. Vos fiches et vos fichiers sont enregistrés dans l'espace privé de l'app, sur ce téléphone. L'éditeur d'AeroFolder n'y a pas accès."),
  ],
  [
    mark("Aucune collecte, aucun suivi"),
    mark("L'app ne contient ni publicité, ni outil de mesure d'audience, ni suivi. Elle n'envoie aucune donnée à l'éditeur ni à des tiers."),
  ],
  [
    mark("Ce que vous choisissez de partager"),
    mark("Quand vous envoyez des documents par e-mail, créez une sauvegarde ou choisissez un dossier cloud, c'est votre messagerie ou l'app que vous choisissez (iCloud Drive, Google Drive, OneDrive…) qui reçoit les fichiers, selon ses propres conditions. La copie dans le cloud se fait directement depuis le téléphone, sans passer par l'éditeur."),
  ],
  [
    mark("Autorisations"),
    mark("Appareil photo et photos : seulement pour joindre un justificatif, quand vous le demandez. Notifications : seulement pour les rappels d'échéance que vous activez, programmés sur le téléphone."),
  ],
  [
    mark("Suppression"),
    mark("Supprimer une fiche efface ses fichiers du téléphone. Désinstaller l'app efface tout son contenu ; seules les sauvegardes que vous avez enregistrées ailleurs sont conservées."),
  ],
  [
    mark("Statuts d'échéance"),
    mark("Les statuts sont calculés à partir des dates que vous saisissez. AeroFolder ne vérifie pas la conformité réglementaire : elle relève de votre organisme."),
  ],
];

export default function PrivacyScreen() {
  const t = useT();
  return (
    <Screen title={t("Confidentialité")} back={t("Mon compte")}>
      {SECTIONS.map(([title, body]) => (
        <Card key={title}>
          <View style={styles.block}>
            <AppText variant="heading">{t(title)}</AppText>
            <AppText variant="muted">{t(body)}</AppText>
          </View>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
});
