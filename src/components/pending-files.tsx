import { FileText, Image as ImageIcon, Paperclip, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from "react-native";

import { MAX_FILES_PER_RECORD, type ParentType } from "@/lib/dossier/constants";
import { openFile } from "@/lib/files/open";
import { detectMime, FileError, importFile, type Picked } from "@/lib/files/store";
import { useFormat, useT } from "@/lib/i18n/locale";
import { colors, spacing } from "@/theme";

import { Button } from "./dossier";
import { chooseSource, pick, type Source } from "./files-section";
import { FormSection } from "./form";
import { AppText } from "./ui";

/**
 * Fichiers choisis dans un formulaire de création, avant que la fiche n'existe :
 * ils restent en attente puis sont copiés dans le dossier une fois la fiche enregistrée.
 */
export function usePendingFiles() {
  const [files, setFiles] = useState<Picked[]>([]);

  /** Enregistre les fichiers sur la fiche créée ; renvoie les échecs, à signaler à l'utilisateur. */
  function commit(parentType: ParentType, parentId: string, t: (s: string) => string): string[] {
    const failures: string[] = [];
    let count = 0;
    for (const p of files) {
      try {
        importFile(parentType, parentId, p, count);
        count++;
      } catch (e) {
        failures.push(`${p.name ?? t("Fichier")} : ${t(e instanceof FileError ? e.message : "Le fichier n'a pas pu être enregistré.")}`);
      }
    }
    return failures;
  }

  return { files, setFiles, commit };
}

/** Prévient si certains fichiers en attente n'ont pas pu être joints à la fiche. */
export function reportFailures(failures: string[], t: (s: string) => string) {
  if (failures.length > 0) Alert.alert(t("Certains fichiers n'ont pas été ajoutés"), failures.join("\n"));
}

export function PendingFilesField({ pending }: { pending: ReturnType<typeof usePendingFiles> }) {
  const t = useT();
  const fmt = useFormat();
  const { files, setFiles } = pending;
  const [busy, setBusy] = useState(false);

  async function add(source: Source) {
    setBusy(true);
    try {
      const picked = await pick(source);
      if (picked === "denied") {
        Alert.alert(t("Accès à l'appareil photo refusé"), t("Autorisez l'accès dans les réglages du téléphone pour prendre un document en photo."));
        return;
      }
      setFiles((current) => [...current, ...picked].slice(0, MAX_FILES_PER_RECORD));
    } catch {
      Alert.alert(t("Le fichier n'a pas pu être enregistré."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormSection title={t("Fichiers ({n}/{max})", { n: files.length, max: MAX_FILES_PER_RECORD })}>
      {files.length === 0 ? (
        <View style={styles.row}>
          <Paperclip size={18} color={colors.inkMuted} />
          <AppText variant="muted" style={styles.flex}>
            {t("Aucun fichier. Ajoutez une photo ou un PDF du justificatif.")}
          </AppText>
        </View>
      ) : (
        files.map((f, i) => {
          const name = f.name ?? t("Fichier");
          const Icon = detectMime(f.mime, name) === "application/pdf" ? FileText : ImageIcon;
          return (
            <View key={`${f.uri}-${i}`} style={styles.row}>
              <Pressable
                onPress={() => void openFile(f.uri, name, f.mime, t)}
                accessibilityRole="button"
                accessibilityLabel={t("Ouvrir {name}", { name })}
                style={({ pressed }) => [styles.open, pressed && styles.pressed]}>
                <Icon size={20} color={colors.navy800} />
                <View style={styles.flex}>
                  <AppText variant="label" numberOfLines={1}>
                    {name}
                  </AppText>
                  {f.size ? <AppText variant="small">{fmt.bytes(f.size)}</AppText> : null}
                </View>
              </Pressable>
              <Pressable
                onPress={() => setFiles((current) => current.filter((_, j) => j !== i))}
                accessibilityRole="button"
                accessibilityLabel={t("Supprimer {name}", { name })}
                hitSlop={8}
                style={styles.trash}>
                <Trash2 size={18} color={colors.danger700} />
              </Pressable>
            </View>
          );
        })
      )}
      {busy ? (
        <ActivityIndicator color={colors.action} />
      ) : files.length < MAX_FILES_PER_RECORD ? (
        <Button label={t("Ajouter un fichier")} variant="secondary" icon={Paperclip} onPress={() => chooseSource(t, (s) => void add(s))} />
      ) : null}
    </FormSection>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  open: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md },
  trash: { padding: spacing.sm },
  pressed: { opacity: 0.6 },
});
