import { router, useLocalSearchParams } from "expo-router";

import { ChoiceField, DateField, FormScreen, FormSection, MultiChoiceField, TextField } from "@/components/form";
import { PendingFilesField, reportFailures, usePendingFiles } from "@/components/pending-files";
import { str, useRecordForm } from "@/components/record";
import { read, write } from "@/lib/db";
import { LICENCE_CATEGORIES, QUALIFICATION_KINDS, type LicenceCategory, type QualificationKind } from "@/lib/dossier/constants";
import { qualificationSchema } from "@/lib/dossier/validation";
import { useT } from "@/lib/i18n/locale";

export default function QualificationForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const t = useT();
  const pending = usePendingFiles();
  const existing = id ? read((r) => r.get("qualifications", id)) : null;
  const f = useRecordForm(
    {
      kind: (existing?.kind ?? "aircraft") as QualificationKind,
      designation: str(existing?.designation),
      manufacturer: str(existing?.manufacturer),
      categories: (existing?.categories ?? []) as LicenceCategory[],
      obtained_on: str(existing?.obtained_on),
      expires_on: str(existing?.expires_on),
      recurrence_months: existing?.recurrence_months ? String(existing.recurrence_months) : "",
      notes: str(existing?.notes),
    },
    qualificationSchema,
  );

  function save() {
    f.submit((data) => {
      const saved = write((r) => (existing ? r.update("qualifications", existing.id, data) : r.insert("qualifications", data)));
      if (existing) router.back();
      else {
        const failures = pending.commit("qualification", saved.id, t);
        router.replace({ pathname: "/dossier/qualifications/[id]", params: { id: saved.id } });
        reportFailures(failures, t);
      }
    });
  }

  return (
    <FormScreen title={existing ? t("Modifier la qualification") : t("Nouvelle qualification")} onSave={save} saving={f.saving} formError={f.formError}>
      <FormSection>
        <ChoiceField
          label={t("Type")}
          required
          options={Object.entries(QUALIFICATION_KINDS).map(([value, label]) => ({ value: value as QualificationKind, label: t(label) }))}
          value={f.values.kind}
          onChange={f.set("kind")}
          error={f.errors.kind}
        />
        <TextField
          label={t("Désignation")}
          required
          value={f.values.designation}
          onChange={f.set("designation")}
          error={f.errors.designation}
          placeholder={t("Ex. : A320 (CFM56), ATR 72, CFM LEAP-1A")}
        />
        <TextField label={t("Constructeur")} value={f.values.manufacturer} onChange={f.set("manufacturer")} error={f.errors.manufacturer} />
        <MultiChoiceField
          label={t("Catégories")}
          options={LICENCE_CATEGORIES.map((c) => ({ value: c, label: c }))}
          value={f.values.categories}
          onChange={f.set("categories")}
          error={f.errors.categories}
        />
      </FormSection>
      <FormSection title={t("Dates")}>
        <DateField label={t("Obtenue le")} value={f.values.obtained_on} onChange={f.set("obtained_on")} error={f.errors.obtained_on} />
        <DateField
          label={t("Échéance")}
          value={f.values.expires_on}
          onChange={f.set("expires_on")}
          error={f.errors.expires_on}
          hint={t("Facultative : aucune durée n'est supposée.")}
        />
        <TextField
          label={t("Périodicité de recyclage (mois)")}
          value={f.values.recurrence_months}
          onChange={f.set("recurrence_months")}
          error={f.errors.recurrence_months}
          keyboardType="number-pad"
          hint={t("Facultative : sert seulement à proposer l'échéance de chaque recyclage.")}
        />
      </FormSection>
      <FormSection title={t("Compléments")}>
        <TextField label={t("Notes")} multiline value={f.values.notes} onChange={f.set("notes")} error={f.errors.notes} />
      </FormSection>
      {existing ? null : <PendingFilesField pending={pending} />}
    </FormScreen>
  );
}
