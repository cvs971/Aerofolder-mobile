import { CloudDownload } from "lucide-react-native";
import { StyleSheet } from "react-native";

import { connectCloud, PROVIDER_NAMES, providerAvailable, useCloudStatus, type ProviderId } from "@/lib/cloud/index.web";
import { useData } from "@/lib/db";
import { useT } from "@/lib/i18n/locale";
import { spacing } from "@/theme";

import { Button } from "./dossier";
import { AppText, Card } from "./ui";

const PROVIDERS: ProviderId[] = ["google", "onedrive"];

/** Accueil d'un téléphone neuf (dossier vide, aucun cloud) : retrouver son dossier en se connectant. */
export function CloudRestoreCard() {
  const t = useT();
  const empty = useData((r) => r.isEmpty());
  const { settings } = useCloudStatus();
  const available = PROVIDERS.filter(providerAvailable);
  if (!empty || settings || available.length === 0) return null;
  return (
    <Card style={styles.card}>
      <AppText variant="label">{t("Vous avez déjà AeroFolder sur un autre appareil ?")}</AppText>
      <AppText variant="small">{t("Connectez-vous à votre cloud : votre dossier et vos documents arrivent ici, et restent à jour sur tous vos appareils.")}</AppText>
      {available.map((p) => (
        <Button key={p} label={t("Récupérer mon dossier depuis {name}", { name: PROVIDER_NAMES[p] })} icon={CloudDownload} variant="secondary" onPress={() => void connectCloud(p)} />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, marginTop: spacing.lg },
});
