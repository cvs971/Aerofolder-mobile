import { router, useLocalSearchParams } from "expo-router";

import { ChoiceField, DateField, FormScreen, FormSection, TextField } from "@/components/form";
import { PendingFilesField, reportFailures, usePendingFiles } from "@/components/pending-files";
import { str, useRecordForm } from "@/components/record";
import { read, write } from "@/lib/db";
import { OTHER_DOCUMENT_CATEGORIES, type OtherDocumentCategory } from "@/lib/dossier/constants";
import { otherDocumentSchema } from "@/lib/dossier/validation";
import { useT } from "@/lib/i18n/locale";

export default function OtherDocumentForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const t = useT();
  const pending = usePendingFiles();
  const existing = id ? read((r) => r.get("other_documents", id)) : null;
  const f = useRecordForm(
    {
      title: str(existing?.title),
      category: (existing?.category ?? "") as OtherDocumentCategory | "",
      issuer: str(existing?.issuer),
      issued_on: str(existing?.issued_on),
      expires_on: str(existing?.expires_on),
      notes: str(existing?.notes),
    },
    otherDocumentSchema,
  );

  function save() {
    f.submit((data) => {
      const saved = write((r) => (existing ? r.update("other_documents", existing.id, data) : r.insert("other_documents", data)));
      if (existing) router.back();
      else {
        const failures = pending.commit("other_document", saved.id, t);
        router.replace({ pathname: "/dossier/autres/[id]", params: { id: saved.id } });
        reportFailures(failures, t);
      }
    });
  }

  return (
    <FormScreen title={existing ? t("Modifier le document") : t("Nouveau document")} onSave={save} saving={f.saving} formError={f.formError}>
      <FormSection>
        <TextField label={t("Intitulé")} required value={f.values.title} onChange={f.set("title")} error={f.errors.title} placeholder={t("Ex. : Passeport, BTS Aéronautique")} />
        <ChoiceField
          label={t("Catégorie")}
          required
          options={Object.entries(OTHER_DOCUMENT_CATEGORIES).map(([value, label]) => ({ value: value as OtherDocumentCategory, label: t(label) }))}
          value={f.values.category}
          onChange={f.set("category")}
          error={f.errors.category}
        />
        <TextField label={t("Émetteur")} value={f.values.issuer} onChange={f.set("issuer")} error={f.errors.issuer} />
      </FormSection>
      <FormSection title={t("Dates")}>
        <DateField label={t("Délivré le")} value={f.values.issued_on} onChange={f.set("issued_on")} error={f.errors.issued_on} />
        <DateField
          label={t("Échéance")}
          value={f.values.expires_on}
          onChange={f.set("expires_on")}
          error={f.errors.expires_on}
          hint={t("Pour une pièce d'identité ou un document à durée limitée.")}
        />
      </FormSection>
      <FormSection title={t("Compléments")}>
        <TextField label={t("Notes")} multiline value={f.values.notes} onChange={f.set("notes")} error={f.errors.notes} />
      </FormSection>
      {existing ? null : <PendingFilesField pending={pending} />}
    </FormScreen>
  );
}
