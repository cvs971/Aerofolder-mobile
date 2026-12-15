import { useSyncExternalStore } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View, type AlertButton } from "react-native";

import { useT } from "@/lib/i18n/locale";
import { colors, radius, spacing } from "@/theme";

import { AppText } from "./ui";

/**
 * Version web : dans le navigateur, Alert.alert de React Native n'affiche rien. On le remplace par une
 * boîte de dialogue dessinée dans la page (avec tous ses boutons), et on ajoute une visionneuse de documents.
 */

type Dialog = { kind: "alert"; title: string; message?: string; buttons: AlertButton[] } | { kind: "file"; url: string; name: string; mime: string; bytes: Uint8Array };

let queue: Dialog[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function push(d: Dialog) {
  queue = [...queue, d];
  emit();
}

function close() {
  const [first, ...rest] = queue;
  if (first?.kind === "file") URL.revokeObjectURL(first.url);
  queue = rest;
  emit();
}

Alert.alert = (title, message, buttons) => push({ kind: "alert", title: title ?? "", message: message ?? undefined, buttons: buttons?.length ? buttons : [{ text: "OK" }] });

/** Affiche un document du dossier en plein écran, avec un bouton pour l'enregistrer ou le partager. */
export function showFile(bytes: Uint8Array, name: string, mime: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  push({ kind: "file", url, name, mime, bytes });
}

/** Partage (ou, à défaut, téléchargement) d'un fichier ; à appeler depuis un appui de l'utilisateur. */
export async function shareOrDownload(bytes: Uint8Array, name: string, mime: string): Promise<void> {
  const file = new File([bytes as BlobPart], name, { type: mime });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // partage annulé
      if (!(e instanceof DOMException && e.name === "NotAllowedError")) throw e;
      // Trop de temps depuis l'appui : on redemande un appui à l'utilisateur.
      return new Promise<void>((resolve) => {
        Alert.alert("Fichier prêt", name, [
          { text: "Annuler", style: "cancel", onPress: () => resolve() },
          { text: "Partager", onPress: () => void navigator.share({ files: [file], title: name }).catch(() => undefined).finally(resolve) },
        ]);
      });
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

export function WebDialogs() {
  const t = useT();
  const current = useSyncExternalStore(subscribe, () => queue[0] ?? null, () => null);
  if (!current) return null;

  if (current.kind === "file") {
    return (
      <View style={styles.viewer}>
        <View style={styles.viewerBar}>
          <Pressable onPress={close} accessibilityRole="button" style={styles.barButton}>
            <AppText variant="label" style={styles.barText}>
              {t("Fermer")}
            </AppText>
          </Pressable>
          <AppText variant="label" numberOfLines={1} style={[styles.barText, styles.flex]}>
            {current.name}
          </AppText>
          <Pressable onPress={() => void shareOrDownload(current.bytes, current.name, current.mime)} accessibilityRole="button" style={styles.barButton}>
            <AppText variant="label" style={styles.barText}>
              {t("Partager")}
            </AppText>
          </Pressable>
        </View>
        {current.mime === "application/pdf" ? (
          <iframe src={current.url} title={current.name} style={{ flex: 1, border: 0, width: "100%", backgroundColor: "#fff" }} />
        ) : (
          <ScrollView contentContainerStyle={styles.imageBox} maximumZoomScale={4}>
            <img src={current.url} alt={current.name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
          </ScrollView>
        )}
      </View>
    );
  }

  const run = (b: AlertButton) => {
    close();
    b.onPress?.();
  };
  return (
    <View style={styles.backdrop}>
      <View style={styles.box} accessibilityRole="alert">
        <AppText variant="label" style={styles.title}>
          {current.title}
        </AppText>
        {current.message ? <AppText style={styles.message}>{current.message}</AppText> : null}
        <View style={styles.buttons}>
          {current.buttons.map((b, i) => (
            <Pressable key={i} onPress={() => run(b)} accessibilityRole="button" style={({ pressed }) => [styles.button, i > 0 && styles.divider, pressed && styles.pressed]}>
              <AppText variant="label" style={[styles.buttonText, b.style === "destructive" && styles.destructive, b.style === "cancel" && styles.cancel]}>
                {b.text ?? "OK"}
              </AppText>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, textAlign: "center" },
  backdrop: { position: "fixed" as "absolute", inset: 0, zIndex: 1000, backgroundColor: "rgba(1, 28, 67, 0.45)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  box: { width: "100%", maxWidth: 340, backgroundColor: colors.white, borderRadius: radius.card, overflow: "hidden" },
  title: { textAlign: "center", paddingHorizontal: spacing.lg, paddingTop: spacing.lg, fontSize: 17 },
  message: { textAlign: "center", paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  buttons: { marginTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.mist300 },
  button: { paddingVertical: spacing.md, alignItems: "center" },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.mist300 },
  pressed: { backgroundColor: colors.mist100 },
  buttonText: { color: colors.watch700, fontSize: 17 },
  destructive: { color: colors.danger700 },
  cancel: { color: colors.inkMuted },
  viewer: { position: "fixed" as "absolute", inset: 0, zIndex: 999, backgroundColor: colors.navy950 },
  viewerBar: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.sm, paddingTop: "env(safe-area-inset-top)" as unknown as number, minHeight: 52 },
  barButton: { padding: spacing.md },
  barText: { color: colors.white },
  imageBox: { flexGrow: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.navy950 },
});
