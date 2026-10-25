import { router, useLocalSearchParams } from "expo-router";

import { ChoiceField, DateField, FormScreen, FormSection, TextField } from "@/components/form";
import { PendingFilesField, reportFailures, usePendingFiles } from "@/components/pending-files";
import { str, useRecordForm } from "@/components/record";
import { read, useData, write } from "@/lib/db";
import { categoriesFromChoice, categoryOptions, choiceFromCategories, KEEP_ORIGINAL } from "@/lib/dossier/categories";
import { experienceRecordSchema } from "@/lib/dossier/validation";
import { useT } from "@/lib/i18n/locale";

/**
 * Justificatif d'expérience sur un matériel. Catégorie au choix simplifié de la version web :
 * B1, B2, B1/B2 (= B1 et B2) ou C ; une ancienne valeur atypique reste conservée telle quelle.
 */
export default function ExperienceRecordForm() {
  const { id, materiel } = useLocalSearchParams<{ id?: string; materiel?: string }>();
  const t = useT();
  const pending = usePendingFiles();
  const existing = id ? read((r) => r.get("experience_records", id)) : null;
  const materials = useData((r) => r.list("materials", { archived: false }));
  const f = useRecordForm(
    {
      material_id: existing?.material_id ?? materiel ?? "",
      category: existing ? (choiceFromCategories(existing.categories) ?? KEEP_ORIGINAL) : "",
      title: str(existing?.title),
      employer: str(existing?.employer),
      started_on: str(existing?.started_on),
      ended_on: str(existing?.ended_on),
      notes: str(existing?.notes),
    },
    experienceRecordSchema,
  );
  const options = categoryOptions(existing?.categories, t);

  function save() {
    const categories = (f.values.category === KEEP_ORIGINAL ? existing?.categories : categoriesFromChoice(f.values.category)) ?? [];
    f.submit(
      (data) => {
        const saved = write((r) => (existing ? r.update("experience_records", existing.id, data) : r.insert("experience_records", data)));
        const failures = existing ? [] : pending.commit("experience", saved.id, t);
        if (existing || materiel) router.back();
        else router.replace({ pathname: "/dossier/experience/materiel/[id]", params: { id: data.material_id } });
        reportFailures(failures, t);
      },
      { categories },
    );
  }

  return (
    <FormScreen title={existing ? t("Modifier le justificatif") : t("Nouveau justificatif")} onSave={save} saving={f.saving} formError={f.formError}>
      <FormSection>
        <ChoiceField
          label={t("Matériel")}
          required
          options={materials.map((m) => ({ value: m.id, label: [m.designation, m.variant].filter(Boolean).join(" · ") }))}
          value={f.values.material_id}
          onChange={f.set("material_id")}
          error={f.errors.material_id}
          hint={materials.length === 0 ? t("Ajoutez d'abord un matériel dans la rubrique Expérience.") : null}
        />
        <ChoiceField label={t("Catégorie")} required options={options} value={f.values.category} onChange={f.set("category")} error={f.errors.categories} />
        <TextField
          label={t("Intitulé")}
          required
          value={f.values.title}
          onChange={f.set("title")}
          error={f.errors.title}
          placeholder={t("Ex. : Attestation d'employeur, relevé d'expérience")}
        />
        <TextField label={t("Employeur ou organisme")} value={f.values.employer} onChange={f.set("employer")} error={f.errors.employer} />
      </FormSection>
      <FormSection title={t("Période")}>
        <DateField label={t("Début")} value={f.values.started_on} onChange={f.set("started_on")} error={f.errors.started_on} />
        <DateField label={t("Fin")} value={f.values.ended_on} onChange={f.set("ended_on")} error={f.errors.ended_on} hint={t("Laissez vide si l'expérience est en cours.")} />
      </FormSection>
      <FormSection title={t("Compléments")}>
        <TextField label={t("Notes")} multiline value={f.values.notes} onChange={f.set("notes")} error={f.errors.notes} />
      </FormSection>
      {existing ? null : <PendingFilesField pending={pending} />}
    </FormScreen>
  );
}
