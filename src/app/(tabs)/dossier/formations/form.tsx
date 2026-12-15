import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";

import { ChoiceField, DateField, FormScreen, FormSection, MultiChoiceField, Notice, SwitchField, TextField } from "@/components/form";
import { PendingFilesField, reportFailures, usePendingFiles } from "@/components/pending-files";
import { str, useRecordForm } from "@/components/record";
import { AppText } from "@/components/ui";
import { read, useData, write } from "@/lib/db";
import { CERTIFICATE_KINDS, type CertificateKind } from "@/lib/dossier/constants";
import {
  computeExpiry,
  describeMonths,
  effectiveFamilies,
  expiryRule,
  linkedSuggestions,
  previousRecurrences,
  RULE_SOURCE_LABEL,
  suggestTitle,
  type Family,
} from "@/lib/dossier/families";
import { certificateSchema } from "@/lib/dossier/validation";
import { useFormat, useT } from "@/lib/i18n/locale";

type Values = {
  family_ids: string[];
  kind: CertificateKind;
  title: string;
  provider: string;
  trained_on: string;
  expires_on: string;
  level_label: string;
  certificate_number: string;
  notes: string;
};

export default function CertificateForm() {
  const { id, family, type } = useLocalSearchParams<{ id?: string; family?: string; type?: string }>();
  const t = useT();
  const pending = usePendingFiles();
  const fmt = useFormat();
  const existing = id ? read((r) => r.get("certificates", id)) : null;
  const families = useData((r) => effectiveFamilies(r.familyPrefs(), r.customFamilies()));
  const certificates = useData((r) => r.trainingCertificates());

  const f = useRecordForm<Values, typeof certificateSchema>(
    {
      family_ids: existing?.family_ids ?? (family ? [family] : []),
      kind: existing?.kind ?? (type === "initial" ? "initial" : "recurrent"),
      title: str(existing?.title),
      provider: str(existing?.provider),
      trained_on: str(existing?.trained_on),
      expires_on: str(existing?.expires_on),
      level_label: str(existing?.level_label),
      certificate_number: str(existing?.certificate_number),
      notes: str(existing?.notes),
    },
    certificateSchema,
  );
  const v = f.values;

  const selected = families.filter((fam) => v.family_ids.includes(fam.id));
  const rule = expiryRule(selected, v.kind);
  const proposal = rule.status === "single" ? computeExpiry(v.trained_on, rule.months) : null;
  const levels = [...new Set(selected.flatMap((fam) => fam.levels))];
  const suggestions = linkedSuggestions(families, v.family_ids);
  const options = families.filter((fam) => fam.visible || v.family_ids.includes(fam.id));

  const toArchive = useMemo(
    () => (v.kind === "recurrent" ? previousRecurrences(certificates, { excludeId: existing?.id, familyIds: v.family_ids, trainedOn: v.trained_on }) : []),
    [certificates, existing?.id, v.kind, v.family_ids, v.trained_on],
  );
  // « Archiver le précédent » est proposé par défaut pour un nouveau certificat seulement.
  const [archivePrevious, setArchivePrevious] = useState(false);

  /**
   * Après un changement de familles, de type ou de date : met à jour l'intitulé et l'échéance proposés,
   * seulement s'ils sont vides ou s'ils valaient encore l'ancienne proposition (une saisie n'est jamais écrasée).
   */
  function change(patch: Partial<Values>) {
    const next = { ...v, ...patch };
    const names = (fams: Family[], ids: string[]) => fams.filter((fam) => ids.includes(fam.id)).map((fam) => t(fam.name));
    const oldTitle = suggestTitle(names(families, v.family_ids), v.kind, t);
    const newTitle = suggestTitle(names(families, next.family_ids), next.kind, t);
    if (!v.title || v.title === oldTitle) next.title = newTitle;

    const nextRule = expiryRule(families.filter((fam) => next.family_ids.includes(fam.id)), next.kind);
    const nextProposal = nextRule.status === "single" ? computeExpiry(next.trained_on, nextRule.months) : null;
    if (nextProposal && (!v.expires_on || v.expires_on === proposal)) next.expires_on = nextProposal;
    if (!nextProposal && v.expires_on && v.expires_on === proposal) next.expires_on = "";
    if (!levelsOf(families, next.family_ids).includes(next.level_label)) next.level_label = "";

    for (const key of Object.keys(patch) as (keyof Values)[]) f.set(key)(next[key] as never);
    f.setValues(next);
  }

  function save() {
    f.submit((data) => {
      const { certificate } = write((r) => r.saveCertificate(existing?.id ?? null, data, (!existing || archivePrevious) && toArchive.length > 0));
      const failures = existing ? [] : pending.commit("certificate", certificate.id, t);
      // Retour à la fiche d'où l'on vient ; sinon, ouverture de la famille du certificat.
      if (existing || family) router.back();
      else router.replace({ pathname: "/dossier/formations/famille/[id]", params: { id: certificate.family_ids[0]! } });
      reportFailures(failures, t);
    });
  }

  return (
    <FormScreen title={existing ? t("Modifier le certificat") : t("Nouveau certificat")} onSave={save} saving={f.saving} formError={f.formError}>
      <FormSection>
        <MultiChoiceField
          label={t("Familles")}
          required
          options={options.map((fam) => ({ value: fam.id, label: t(fam.name) }))}
          value={v.family_ids}
          onChange={(ids) => change({ family_ids: ids })}
          error={f.errors.family_ids}
          hint={t("Un même certificat peut couvrir plusieurs familles liées.")}
        />
        {suggestions.length > 0 ? (
          <Notice>{t("Famille liée : {names}. Cochez-la si ce certificat la couvre aussi.", { names: suggestions.map((s) => t(s.name)).join(", ") })}</Notice>
        ) : null}
        <ChoiceField
          label={t("Type")}
          required
          options={Object.entries(CERTIFICATE_KINDS).map(([value, label]) => ({ value: value as CertificateKind, label: t(label) }))}
          value={v.kind}
          onChange={(kind) => change({ kind })}
          error={f.errors.kind}
        />
        <TextField label={t("Intitulé")} required value={v.title} onChange={f.set("title")} error={f.errors.title} />
        {levels.length > 0 ? (
          <ChoiceField
            label={t("Niveau")}
            options={levels.map((l) => ({ value: l, label: t(l) }))}
            value={v.level_label}
            onChange={f.set("level_label")}
            error={f.errors.level_label}
          />
        ) : null}
        <TextField label={t("Organisme de formation")} value={v.provider} onChange={f.set("provider")} error={f.errors.provider} />
      </FormSection>

      <FormSection title={t("Dates")}>
        <DateField label={t("Date de formation")} required value={v.trained_on} onChange={(trained_on) => change({ trained_on })} error={f.errors.trained_on} />
        <DateField label={t("Échéance")} value={v.expires_on} onChange={f.set("expires_on")} error={f.errors.expires_on} />
        {rule.status === "single" ? (
          <Notice>
            {t("Échéance proposée : formation + {duree} ({source} : {names}). Vous pouvez la modifier.", {
              duree: describeMonths(rule.months, t),
              source: t(RULE_SOURCE_LABEL[rule.source]),
              names: rule.names.map((n) => t(n)).join(", "),
            })}
          </Notice>
        ) : rule.status === "conflict" ? (
          <Notice tone="warn">
            {t("Les familles choisies ont des périodicités différentes ({detail}). Saisissez l'échéance vous-même.", {
              detail: rule.rules.map((r) => `${r.names.map((n) => t(n)).join(", ")} : ${describeMonths(r.months, t)}`).join(" ; "),
            })}
          </Notice>
        ) : v.kind === "initial" ? (
          <AppText variant="small">{t("Une formation initiale n'a pas de périodicité : renseignez une échéance seulement si le certificat en porte une.")}</AppText>
        ) : null}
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
      {existing ? null : <PendingFilesField pending={pending} />}
    </FormScreen>
  );
}

function levelsOf(families: Family[], ids: string[]): string[] {
  return families.filter((fam) => ids.includes(fam.id)).flatMap((fam) => fam.levels);
}
