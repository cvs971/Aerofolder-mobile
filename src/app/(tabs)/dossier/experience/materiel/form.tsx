import { router, useLocalSearchParams } from "expo-router";

import { ChoiceField, FormScreen, FormSection, TextField } from "@/components/form";
import { str, useRecordForm } from "@/components/record";
import { read, write } from "@/lib/db";
import { MATERIAL_KINDS, type MaterialKind } from "@/lib/dossier/constants";
import { materialSchema } from "@/lib/dossier/validation";
import { useT } from "@/lib/i18n/locale";

export default function MaterialForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const t = useT();
  const existing = id ? read((r) => r.get("materials", id)) : null;
  const f = useRecordForm(
    {
      kind: (existing?.kind ?? "aircraft") as MaterialKind,
      kind_label: str(existing?.kind_label),
      designation: str(existing?.designation),
      manufacturer: str(existing?.manufacturer),
      variant: str(existing?.variant),
      notes: str(existing?.notes),
    },
    materialSchema,
  );

  function save() {
    f.submit((data) => {
      const saved = write((r) => (existing ? r.update("materials", existing.id, data) : r.insert("materials", data)));
      if (existing) router.back();
      else router.replace({ pathname: "/dossier/experience/materiel/[id]", params: { id: saved.id } });
    });
  }

  return (
    <FormScreen title={existing ? t("Modifier le matériel") : t("Nouveau matériel")} onSave={save} saving={f.saving} formError={f.formError}>
      <FormSection>
        <ChoiceField
          label={t("Type de matériel")}
          required
          options={Object.entries(MATERIAL_KINDS).map(([value, label]) => ({ value: value as MaterialKind, label: t(label) }))}
          value={f.values.kind}
          onChange={f.set("kind")}
          error={f.errors.kind}
        />
        {f.values.kind === "other" ? <TextField label={t("Précisez le type")} required value={f.values.kind_label} onChange={f.set("kind_label")} error={f.errors.kind_label} /> : null}
        <TextField
          label={t("Désignation")}
          required
          value={f.values.designation}
          onChange={f.set("designation")}
          error={f.errors.designation}
          placeholder={t("Ex. : A320, CFM56-5B, APU 131-9A")}
        />
        <TextField label={t("Variante")} value={f.values.variant} onChange={f.set("variant")} error={f.errors.variant} />
        <TextField label={t("Constructeur")} value={f.values.manufacturer} onChange={f.set("manufacturer")} error={f.errors.manufacturer} />
        <TextField label={t("Notes")} multiline value={f.values.notes} onChange={f.set("notes")} error={f.errors.notes} />
      </FormSection>
    </FormScreen>
  );
}
