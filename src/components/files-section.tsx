import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { ChevronRight, Cloud, FileText, Image as ImageIcon, Paperclip, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { ActionSheetIOS, ActivityIndicator, Alert, Platform, Pressable, StyleSheet, View } from "react-native";

import { useData } from "@/lib/db";
import { MAX_FILES_PER_RECORD, type ParentType } from "@/lib/dossier/constants";
import { cloudDeleteNote, openStoredFile } from "@/lib/cloud";
import { FileError, importFile, removeFile, type Picked } from "@/lib/files/store";
import { useFormat, useT } from "@/lib/i18n/locale";
import { colors, spacing } from "@/theme";

import { Button, confirmDestructive } from "./dossier";
import { AppText, Card, SectionTitle } from "./ui";

export type Source = "camera" | "photos" | "document";

export async function pick(source: Source): Promise<Picked[] | "denied"> {
  if (source === "document") {
    const r = await DocumentPicker.getDocumentAsync({
      type: Platform.OS === "web" ? ["application/pdf", "image/*"] : ["application/pdf", "image/jpeg", "image/png", "image/heic"],
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (r.canceled) return [];
    return r.assets.map((a) => ({ uri: a.uri, name: a.name, mime: a.mimeType ?? null, size: a.size ?? null }));
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.8, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible };
  if (source === "camera") {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return "denied";
  }
  const r = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: true });
  if (r.canceled) return [];
  return r.assets.map((a) => ({ uri: a.uri, name: a.fileName ?? null, mime: a.mimeType ?? "image/jpeg", size: a.fileSize ?? null }));
}

/** Fichiers d'une fiche sous sa ligne dans la liste de la rubrique : un appui ouvre le fichier. */
export function ItemFiles({ parentType, parentIds }: { parentType: ParentType; parentIds: string[] }) {
  const t = useT();
  const files = useData((r) => parentIds.flatMap((id) => r.listFiles(parentType, id)));
  if (files.length === 0) {
    return (
      <View style={styles.itemFile}>
        <Paperclip size={16} color={colors.mist300} />
        <AppText variant="small">{t("Aucun fichier joint")}</AppText>
      </View>
    );
  }
  return (
    <View>
      {files.map((f) => {
        const Icon = f.mime === "application/pdf" ? FileText : ImageIcon;
        return (
          <Pressable
            key={f.id}
            onPress={() => void openStoredFile(f, t)}
            accessibilityRole="button"
            accessibilityLabel={t("Ouvrir {name}", { name: f.name })}
            style={({ pressed }) => [styles.itemFile, pressed && styles.pressed]}>
            <Icon size={16} color={colors.navy800} />
            <AppText variant="small" numberOfLines={1} style={[styles.flex, styles.itemFileName]}>
              {f.name}
            </AppText>
            {f.cloud_path ? <Cloud size={15} color={colors.inkMuted} accessibilityLabel={t("Archivé dans le cloud")} /> : null}
            <ChevronRight size={16} color={colors.mist300} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** Menu « photo, galerie ou PDF » (feuille d'actions sur iPhone, boîte de dialogue sur Android). */
export function chooseSource(t: (s: string) => string, onChoose: (source: Source) => void) {
  // Navigateur : le sélecteur de fichiers de Safari propose déjà photo, photothèque et fichiers.
  if (Platform.OS === "web") return onChoose("document");
  const labels = [t("Prendre une photo"), t("Choisir dans les photos"), t("Choisir un fichier (PDF)"), t("Annuler")];
  const sources: Source[] = ["camera", "photos", "document"];
  if (Platform.OS === "ios") {
    ActionSheetIOS.showActionSheetWithOptions({ options: labels, cancelButtonIndex: 3 }, (i) => {
      if (i < 3) onChoose(sources[i]!);
    });
  } else {
    Alert.alert(t("Ajouter un fichier"), undefined, [
      ...sources.map((s, i) => ({ text: labels[i]!, onPress: () => onChoose(s) })),
      { text: labels[3]!, style: "cancel" as const },
    ]);
  }
}

/** Fichiers d'une fiche : ajout par photo, galerie ou document ; consultation ; suppression. */
export function FilesSection({ parentType, parentId }: { parentType: ParentType; parentId: string }) {
  const t = useT();
  const fmt = useFormat();
  const files = useData((r) => r.listFiles(parentType, parentId));
  const [busy, setBusy] = useState(false);

  async function add(source: Source) {
    setBusy(true);
    try {
      const picked = await pick(source);
      if (picked === "denied") {
        Alert.alert(t("Accès à l'appareil photo refusé"), t("Autorisez l'accès dans les réglages du téléphone pour prendre un document en photo."));
        return;
      }
      const failures: string[] = [];
      let count = files.length;
      for (const p of picked) {
        try {
          importFile(parentType, parentId, p, count);
          count++;
        } catch (e) {
          failures.push(`${p.name ?? t("Fichier")} : ${t(e instanceof FileError ? e.message : "Le fichier n'a pas pu être enregistré.")}`);
        }
      }
      if (failures.length > 0) Alert.alert(t("Certains fichiers n'ont pas été ajoutés"), failures.join("\n"));
    } catch {
      Alert.alert(t("Le fichier n'a pas pu être enregistré."));
    } finally {
      setBusy(false);
    }
  }

  function remove(id: string, name: string) {
    confirmDestructive({
      title: t("Supprimer ce fichier ?"),
      message: t("« {name} » sera effacé de ce téléphone.", { name }) + cloudDeleteNote(t),
      confirm: t("Supprimer"),
      cancel: t("Annuler"),
      onConfirm: () => removeFile(id),
    });
  }

  return (
    <>
      <SectionTitle>{t("Fichiers ({n}/{max})", { n: files.length, max: MAX_FILES_PER_RECORD })}</SectionTitle>
      <Card>
        {files.length === 0 ? (
          <View style={styles.empty}>
            <Paperclip size={18} color={colors.inkMuted} />
            <AppText variant="muted" style={styles.flex}>
              {t("Aucun fichier. Ajoutez une photo ou un PDF du justificatif.")}
            </AppText>
          </View>
        ) : (
          files.map((f, i) => {
            const Icon = f.mime === "application/pdf" ? FileText : ImageIcon;
            return (
              <View key={f.id} style={[styles.row, i < files.length - 1 && styles.divider]}>
                <Pressable
                  onPress={() => void openStoredFile(f, t)}
                  accessibilityRole="button"
                  accessibilityLabel={t("Ouvrir {name}", { name: f.name })}
                  style={({ pressed }) => [styles.open, pressed && styles.pressed]}>
                  <Icon size={20} color={colors.navy800} />
                  <View style={styles.flex}>
                    <AppText variant="label" numberOfLines={1}>
                      {f.name}
                    </AppText>
                    <AppText variant="small">{[fmt.bytes(f.size_bytes), fmt.dateShort(f.added_at), f.cloud_path ? t("Archivé dans le cloud") : null].filter(Boolean).join(" · ")}</AppText>
                  </View>
                </Pressable>
                <Pressable onPress={() => remove(f.id, f.name)} accessibilityRole="button" accessibilityLabel={t("Supprimer {name}", { name: f.name })} hitSlop={8} style={styles.trash}>
                  <Trash2 size={18} color={colors.danger700} />
                </Pressable>
              </View>
            );
          })
        )}
      </Card>
      {busy ? (
        <ActivityIndicator color={colors.action} />
      ) : files.length < MAX_FILES_PER_RECORD ? (
        <Button label={t("Ajouter un fichier")} variant="secondary" icon={Paperclip} onPress={() => chooseSource(t, (s) => void add(s))} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  empty: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.mist200 },
  open: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md },
  trash: { padding: spacing.sm },
  pressed: { opacity: 0.6 },
  itemFile: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 36, paddingLeft: spacing.sm },
  itemFileName: { color: colors.navy800 },
});
