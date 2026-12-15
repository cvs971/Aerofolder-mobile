import { Alert } from "react-native";

import { showFile } from "@/components/web-dialogs";

import { detectMime, fetchBytes } from "./store.web";

/** Version web : aperçu d'un fichier choisi (pas encore enregistré) dans la visionneuse de la page. */
export async function openFile(uri: string, name: string, mime: string | null, t: (s: string) => string): Promise<void> {
  try {
    showFile(await fetchBytes(uri), name, detectMime(mime, name) ?? "application/octet-stream");
  } catch {
    Alert.alert(t("Fichier introuvable"));
  }
}
