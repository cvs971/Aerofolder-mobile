import { SearchX } from "lucide-react-native";

import { useT } from "@/lib/i18n/locale";

import { EmptyState } from "./dossier";
import { Screen } from "./ui";

/** Fiche absente (supprimée entre-temps) : on le dit, sans écran vide. */
export function NotFound() {
  const t = useT();
  return (
    <Screen back={t("Retour")}>
      <EmptyState icon={SearchX} title={t("Fiche introuvable")} text={t("Elle a peut-être été supprimée.")} />
    </Screen>
  );
}
