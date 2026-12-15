import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";

import { DateField, FormScreen, FormSection, Notice, SwitchField, TextField } from "@/components/form";
import { NotFound } from "@/components/not-found";
import { str, useRecordForm } from "@/components/record";
import { read, useData, write } from "@/lib/db";
import { computeExpiry, describeMonths, previousRecurrences } from "@/lib/dossier/families";
import { qualificationTrainingSchema } from "@/lib/dossier/validation";
import { useFormat, useT } from "@/lib/i18n/locale";

/**
 * Recyclage d'une qualification (comme la version web) : un certificat rattaché à la qualification.
 * L'échéance est proposée à partir de la périodicité de la qualification, jamais imposée.
 */
export default function QualificationTrainingForm() {
  const { qualification, id } = useLocalSearchParams<{ qualification: string; id?: string }>();
  const t = useT();
  const fmt = useFormat();
  const q = read((r) => r.get("qualifications", qualification));
  const existing = id ? read((r) => r.get("certificates", id)) : null;
  const trainings = useData((r) => r.qualificationTrainings(qualification));
  const [archivePrevious, setArchivePrevious] = useState(false);

  const f = useRecordForm(
    {
      qualification_id: qualification,
      title: str(existing?.title) || (q ? `${q.designation} - ${t("recyclage")}` : ""),
      provider: str(existing?.provider),
      trained_on: str(existing?.trained_on),
      expires_on: str(existing?.expires_on),
      certificate_number: str(existing?.certificate_number),
      notes: str(existing?.notes),
    },
    qualificationTrainingSchema,
  );
  const v = f.values;
  const proposal = q?.recurrence_months ? computeExpiry(v.trained_on, q.recurrence_months) : null;

  const toArchive = useMemo(
    () =>
      previousRecurrences(
        trainings.map((c) => ({ ...c, family_ids: ["qualification"] })),
        { excludeId: existing?.id, familyIds: ["qualification"], trainedOn: v.trained_on },
      ),
    [trainings, existing?.id, v.trained_on],
  );

  if (!q) return <NotFound />;

  /** Une nouvelle date de formation propose l'échéance, sans écraser une date saisie à la main. */
  function changeTrainedOn(trained_on: string) {
    const next = q?.recurrence_months ? computeExpiry(trained_on, q.recurrence_months) : null;
    f.set("trained_on")(trained_on);
    if (next && (!v.expires_on || v.expires_on === proposal)) f.set("expires_on")(next);
  }

  function save() {
    f.submit((data) => {
      write((r) => r.saveCertificate(existing?.id ?? null, data, (!existing || archivePrevious) && toArchive.length > 0));
      router.back();
    });
  }

  return (
    <FormScreen title={existing ? t("Modifier le recyclage") : t("Nouveau recyclage")} onSave={save} saving={f.saving} formError={f.formError}>
      <FormSection title={q.designation}>
        <TextField label={t("Intitulé")} required value={v.title} onChange={f.set("title")} error={f.errors.title} />
        <TextField label={t("Organisme de formation")} value={v.provider} onChange={f.set("provider")} error={f.errors.provider} />
      </FormSection>
      <FormSection title={t("Dates")}>
        <DateField label={t("Date de formation")} required value={v.trained_on} onChange={changeTrainedOn} error={f.errors.trained_on} />
        <DateField label={t("Échéance")} value={v.expires_on} onChange={f.set("expires_on")} error={f.errors.expires_on} />
        {q.recurrence_months ? (
          <Notice>{t("Échéance proposée : formation + {duree} (périodicité de la qualification). Vous pouvez la modifier.", { duree: describeMonths(q.recurrence_months, t) })}</Notice>
        ) : (
          <Notice>{t("Aucune périodicité n'est paramétrée pour cette qualification : saisissez l'échéance si elle figure sur le certificat.")}</Notice>
        )}
      </FormSection>
      {toArchive.length > 0 ? (
        <FormSection title={t("Recyclage précédent")}>
          {existing ? (
            <SwitchField
              label={t("Archiver le recyclage précédent")}
              hint={toArchive.map((c) => `${c.title} (${fmt.dateShort(c.trained_on)})`).join("\n")}
              value={archivePrevious}
              onChange={setArchivePrevious}
            />
          ) : (
            // Nouveau recyclage : le précédent passe aux archives d'office.
            <Notice>
              {`${t("Le recyclage précédent passera dans les archives")} :\n${toArchive.map((c) => `${c.title} (${fmt.dateShort(c.trained_on)})`).join("\n")}`}
            </Notice>
          )}
        </FormSection>
      ) : null}
      <FormSection title={t("Compléments")}>
        <TextField label={t("Numéro de certificat")} value={v.certificate_number} onChange={f.set("certificate_number")} error={f.errors.certificate_number} />
        <TextField label={t("Notes")} multiline value={v.notes} onChange={f.set("notes")} error={f.errors.notes} />
      </FormSection>
    </FormScreen>
  );
}
