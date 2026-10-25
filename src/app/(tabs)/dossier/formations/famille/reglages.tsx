import { router, useLocalSearchParams } from "expo-router";
import { Trash2 } from "lucide-react-native";
import { useState } from "react";

import { Button, confirmDestructive, Details } from "@/components/dossier";
import { FormScreen, FormSection, Notice, SwitchField, TextField } from "@/components/form";
import { useRecordForm } from "@/components/record";
import { AppText } from "@/components/ui";
import { read, write } from "@/lib/db";
import { describeMonths, effectiveFamilies } from "@/lib/dossier/families";
import { customFamilySchema } from "@/lib/dossier/validation";
import { useT } from "@/lib/i18n/locale";
import { mark } from "@/lib/i18n/translate";

/**
 * Réglage d'une famille. Famille AeroFolder : seule la périodicité personnelle se change (la référence
 * reste affichée). Famille personnelle : nom, périodicité, suppression si aucun certificat n'y est rattaché.
 */
export default function FamilyForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const t = useT();
  const family = id ? read((r) => effectiveFamilies(r.familyPrefs(), r.customFamilies()).find((f) => f.id === id)) : undefined;
  const usage = id ? read((r) => r.familyUsage(id)) : 0;
  const ref = family?.reference ?? null;
  const [overridden, setOverridden] = useState(family?.source === "personal");

  const f = useRecordForm(
    { name: family && !ref ? family.name : ref ? ref.name : "", recurrence_months: family?.recurrenceMonths ? String(family.recurrenceMonths) : "" },
    customFamilySchema,
  );

  function save() {
    f.submit((data) => {
      write((r) => {
        if (ref) r.setFamilyPref(ref.id, { recurrence_overridden: overridden, recurrence_months: overridden ? data.recurrence_months : null });
        else if (family) r.updateCustomFamily(family.id, data);
        else r.createCustomFamily(data);
      });
      router.back();
    });
  }

  function remove() {
    if (!family || ref) return;
    confirmDestructive({
      title: t("Supprimer cette famille ?"),
      message: t("Elle ne sera plus proposée."),
      confirm: t("Supprimer"),
      cancel: t("Annuler"),
      onConfirm: () => {
        try {
          write((r) => r.deleteCustomFamily(family.id));
          router.dismissTo("/dossier/formations");
        } catch (e) {
          f.setFormError(e instanceof Error ? e.message : mark("L'enregistrement a échoué."));
        }
      },
    });
  }

  return (
    <FormScreen title={ref ? t(ref.name) : family ? t("Modifier la famille") : t("Nouvelle famille")} onSave={save} saving={f.saving} formError={f.formError}>
      {ref ? (
        <>
          <Details
            rows={[
              [t("Description"), t(ref.description)],
              [t("Périodicité de référence"), describeMonths(ref.recurrenceMonths, t)],
              [t("Source"), t(ref.source)],
              [t("Périmètre"), t(ref.scope)],
            ]}
          />
          <FormSection title={t("Mon réglage")}>
            <SwitchField
              label={t("Utiliser ma propre périodicité")}
              hint={t("Par exemple si votre organisme impose un rythme différent. La référence ne change pas.")}
              value={overridden}
              onChange={setOverridden}
            />
            {overridden ? (
              <TextField
                label={t("Périodicité (mois)")}
                value={f.values.recurrence_months}
                onChange={f.set("recurrence_months")}
                error={f.errors.recurrence_months}
                keyboardType="number-pad"
                hint={t("Laissez vide pour ne proposer aucune échéance.")}
              />
            ) : null}
          </FormSection>
        </>
      ) : (
        <FormSection>
          <TextField label={t("Nom")} required value={f.values.name} onChange={f.set("name")} error={f.errors.name} />
          <TextField
            label={t("Périodicité (mois)")}
            value={f.values.recurrence_months}
            onChange={f.set("recurrence_months")}
            error={f.errors.recurrence_months}
            keyboardType="number-pad"
            hint={t("Facultative : sert seulement à proposer l'échéance d'un recyclage.")}
          />
        </FormSection>
      )}
      {usage > 0 ? <AppText variant="small">{t("{n} certificat(s) rattaché(s) à cette famille.", { n: usage })}</AppText> : null}
      {family && !ref ? (
        usage > 0 ? (
          <Notice>{t("Cette famille ne peut pas être supprimée tant que des certificats y sont rattachés. Vous pouvez la masquer.")}</Notice>
        ) : (
          <Button label={t("Supprimer la famille")} variant="danger" icon={Trash2} onPress={remove} />
        )
      ) : null}
    </FormScreen>
  );
}
