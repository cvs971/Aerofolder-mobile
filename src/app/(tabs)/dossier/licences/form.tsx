import { router, useLocalSearchParams } from "expo-router";

import { DateField, FormScreen, FormSection, MultiChoiceField, TextField } from "@/components/form";
import { PendingFilesField, reportFailures, usePendingFiles } from "@/components/pending-files";
import { str, useRecordForm } from "@/components/record";
import { read, write } from "@/lib/db";
import { LICENCE_CATEGORIES, type LicenceCategory } from "@/lib/dossier/constants";
import { licenceSchema } from "@/lib/dossier/validation";
import { useT } from "@/lib/i18n/locale";

export default function LicenceForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const t = useT();
  const pending = usePendingFiles();
  const existing = id ? read((r) => r.get("licences", id)) : null;
  const f = useRecordForm(
    {
      licence_number: str(existing?.licence_number),
      authority: str(existing?.authority),
      categories: (existing?.categories ?? []) as LicenceCategory[],
      issued_on: str(existing?.issued_on),
      expires_on: str(existing?.expires_on),
      limitations: str(existing?.limitations),
      notes: str(existing?.notes),
    },
    licenceSchema,
  );

  function save() {
    const ok = f.submit((data) => {
      const saved = write((r) => (existing ? r.update("licences", existing.id, data) : r.insert("licences", data)));
      if (existing) router.back();
      else {
        const failures = pending.commit("licence", saved.id, t);
        router.replace({ pathname: "/dossier/licences/[id]", params: { id: saved.id } });
        reportFailures(failures, t);
      }
    });
    return ok;
  }

  return (
    <FormScreen title={existing ? t("Modifier la licence") : t("Nouvelle licence")} onSave={save} saving={f.saving} formError={f.formError}>
      <FormSection>
        <TextField label={t("Numéro de licence")} required value={f.values.licence_number} onChange={f.set("licence_number")} error={f.errors.licence_number} autoCapitalize="characters" />
        <TextField
          label={t("Autorité de délivrance")}
          required
          value={f.values.authority}
          onChange={f.set("authority")}
          error={f.errors.authority}
          placeholder={t("Ex. : DSAC, EASA, UK CAA")}
        />
        <MultiChoiceField
          label={t("Catégories")}
          options={LICENCE_CATEGORIES.map((c) => ({ value: c, label: c }))}
          value={f.values.categories}
          onChange={f.set("categories")}
          error={f.errors.categories}
        />
      </FormSection>
      <FormSection title={t("Dates")}>
        <DateField label={t("Délivrée le")} value={f.values.issued_on} onChange={f.set("issued_on")} error={f.errors.issued_on} />
        <DateField
          label={t("Échéance")}
          value={f.values.expires_on}
          onChange={f.set("expires_on")}
          error={f.errors.expires_on}
          hint={t("Facultative : laissez vide si la licence n'en porte pas.")}
        />
      </FormSection>
      <FormSection title={t("Compléments")}>
        <TextField label={t("Limitations")} multiline value={f.values.limitations} onChange={f.set("limitations")} error={f.errors.limitations} />
        <TextField label={t("Notes")} multiline value={f.values.notes} onChange={f.set("notes")} error={f.errors.notes} />
      </FormSection>
      {existing ? null : <PendingFilesField pending={pending} />}
    </FormScreen>
  );
}
