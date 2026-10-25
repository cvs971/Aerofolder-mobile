import { File } from "expo-file-system";
import { Alert } from "react-native";

import { detectMime } from "./store";

/**
 * Ouvre un fichier dans le lecteur du téléphone : Aperçu (Quick Look) sur iPhone, avec partage et
 * annotation ; sur Android, le lecteur PDF ou la galerie installés. Le nom d'origine sert de titre.
 */
export async function openFile(uri: string, name: string, mime: string | null, t: (s: string) => string): Promise<void> {
  const file = new File(uri);
  if (!file.exists) {
    Alert.alert(t("Fichier introuvable"), t("Il a peut-être été supprimé de ce téléphone."));
    return;
  }
  const mimeType = detectMime(mime, name) ?? undefined;
  try {
    await File.preview(file, { title: name, mimeType });
  } catch {
    Alert.alert(mimeType === "application/pdf" ? t("Aucune application ne peut ouvrir ce PDF.") : t("Ce fichier ne peut pas être ouvert sur ce téléphone."));
  }
}
