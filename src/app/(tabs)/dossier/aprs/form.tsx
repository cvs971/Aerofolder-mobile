import { router, useLocalSearchParams } from "expo-router";

import { DateField, FormScreen, FormSection, MultiChoiceField, TextField } from "@/components/form";
import { PendingFilesField, reportFailures, usePendingFiles } from "@/components/pending-files";
import { str, useRecordForm } from "@/components/record";
import { read, write } from "@/lib/db";
import { LICENCE_CATEGORIES, type LicenceCategory } from "@/lib/dossier/constants";
import { aprsCardSchema } from "@/lib/dossier/validation";
import { useT } from "@/lib/i18n/locale";

export default function AprsCardForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const t = useT();
  const pending = usePendingFiles();
  const existing = id ? read((r) => r.get("aprs_cards", id)) : null;
  const f = useRecordForm(
    {
      card_number: str(existing?.card_number),
      organisation: str(existing?.organisation),
      categories: (existing?.categories ?? []) as LicenceCategory[],
      scope: str(existing?.scope),
      issued_on: str(existing?.issued_on),
      expires_on: str(existing?.expires_on),
      notes: str(existing?.notes),
    },
    aprsCardSchema,
  );

  function save() {
    f.submit((data) => {
      const saved = write((r) => (existing ? r.update("aprs_cards", existing.id, data) : r.insert("aprs_cards", data)));
      if (existing) router.back();
      else {
        const failures = pending.commit("aprs", saved.id, t);
        router.replace({ pathname: "/dossier/aprs/[id]", params: { id: saved.id } });
        reportFailures(failures, t);
      }
    });
  }

  return (
    <FormScreen title={existing ? t("Modifier la carte APRS") : t("Nouvelle carte APRS")} onSave={save} saving={f.saving} formError={f.formError}>
      <FormSection>
        <TextField label={t("Numéro de carte")} required value={f.values.card_number} onChange={f.set("card_number")} error={f.errors.card_number} autoCapitalize="characters" />
        <TextField
          label={t("Organisme de maintenance")}
          required
          value={f.values.organisation}
          onChange={f.set("organisation")}
          error={f.errors.organisation}
          placeholder={t("Ex. : organisme Part-145 qui a délivré la carte")}
        />
        <MultiChoiceField
          label={t("Catégories")}
          options={LICENCE_CATEGORIES.map((c) => ({ value: c, label: c }))}
          value={f.values.categories}
          onChange={f.set("categories")}
          error={f.errors.categories}
        />
        <TextField
          label={t("Portée")}
          multiline
          value={f.values.scope}
          onChange={f.set("scope")}
          error={f.errors.scope}
          placeholder={t("Ex. : A320 (CFM56), ATR 72-600")}
        />
      </FormSection>
      <FormSection title={t("Dates")}>
        <DateField label={t("Délivrée le")} value={f.values.issued_on} onChange={f.set("issued_on")} error={f.errors.issued_on} />
        <DateField
          label={t("Échéance")}
          value={f.values.expires_on}
          onChange={f.set("expires_on")}
          error={f.errors.expires_on}
          hint={t("Facultative : laissez vide si la carte n'en porte pas.")}
        />
      </FormSection>
      <FormSection title={t("Compléments")}>
        <TextField label={t("Notes")} multiline value={f.values.notes} onChange={f.set("notes")} error={f.errors.notes} />
      </FormSection>
      {existing ? null : <PendingFilesField pending={pending} />}
    </FormScreen>
  );
}
