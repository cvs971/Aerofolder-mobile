import { router } from "expo-router";
import { Archive, ArchiveRestore } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import type { z } from "zod";

import { write } from "@/lib/db";
import type { TableName } from "@/lib/db/repo";
import type { ParentType } from "@/lib/dossier/constants";
import { validate, type FieldErrors } from "@/lib/dossier/validation";
import { removeRecord } from "@/lib/files/store";
import { useT } from "@/lib/i18n/locale";
import { mark } from "@/lib/i18n/translate";
import { spacing } from "@/theme";

import { Button, confirmDestructive } from "./dossier";
import type { TitleRemove } from "./ui";
import { cloudDeleteNote } from "@/lib/cloud";

/**
 * État d'un formulaire de fiche : valeurs saisies, erreurs par champ, enregistrement.
 * L'écran ne se ferme qu'après une écriture réussie en base.
 */
export function useRecordForm<V extends Record<string, unknown>, S extends z.ZodType>(initial: V, schema: S) {
  const [values, setValues] = useState<V>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function set<K extends keyof V>(key: K) {
    return (value: V[K]) => {
      setValues((v) => ({ ...v, [key]: value }));
      setErrors((e) => {
        if (!(key in e)) return e;
        const next = { ...e };
        delete next[key as string];
        return next;
      });
    };
  }

  /** Valide puis enregistre ; renvoie true si l'écriture a réussi. */
  function submit(save: (data: z.output<S>) => void, overrides: Record<string, unknown> = {}): boolean {
    if (saving) return false;
    const result = validate(schema, { ...values, ...overrides });
    if (!result.ok) {
      setErrors(result.errors);
      setFormError(mark("Vérifiez les champs signalés."));
      return false;
    }
    setSaving(true);
    try {
      save(result.data);
      return true;
    } catch (e) {
      setFormError(e instanceof Error ? e.message : mark("L'enregistrement a échoué."));
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { values, set, setValues, errors, formError, setFormError, saving, submit };
}

/** Champs texte : null en base, chaîne vide dans le formulaire. */
export const str = (v: string | null | undefined) => v ?? "";

/** Corbeille du titre d'une fiche : confirmation, puis suppression de la fiche et de ses fichiers. */
export function useRemoveRecord(parentType: ParentType, id: string): TitleRemove {
  const t = useT();
  return {
    label: t("Supprimer"),
    onPress: () =>
      confirmDestructive({
        title: t("Supprimer cette fiche ?"),
        message: t("La fiche et ses fichiers seront effacés de ce téléphone. Cette action est définitive.") + cloudDeleteNote(t),
        confirm: t("Supprimer"),
        cancel: t("Annuler"),
        onConfirm: () => {
          removeRecord(parentType, id);
          router.back();
        },
      }),
  };
}

/** Archiver ou restaurer une fiche (modifier et supprimer sont à côté du titre). */
export function RecordActions({ table, id, archived, canArchive = true }: { table: TableName; id: string; archived?: boolean; canArchive?: boolean }) {
  const t = useT();
  if (!canArchive) return null;
  return (
    <View style={styles.actions}>
      <Button
        label={archived ? t("Restaurer") : t("Archiver")}
        variant="secondary"
        icon={archived ? ArchiveRestore : Archive}
        onPress={() => write((r) => r.setArchived(table, id, !archived))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
});
