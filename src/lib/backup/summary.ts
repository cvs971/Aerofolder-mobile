import type { Snapshot } from "@/lib/db/repo";
import { recordCategoryLabel } from "@/lib/dossier/categories";
import { CERTIFICATE_KINDS, materialKindLabel, OTHER_DOCUMENT_CATEGORIES, QUALIFICATION_KINDS } from "@/lib/dossier/constants";
import { effectiveFamilies } from "@/lib/dossier/families";
import { expiryStatus } from "@/lib/dossier/status";
import type { Format } from "@/lib/i18n/format";
import type { TFunction } from "@/lib/i18n/translate";

import { folderResolver, type BackupLabels } from "./archive";

export type SummaryItem = {
  title: string;
  detail: string | null;
  date: string | null;
  expiry: string | null;
  status: { label: string; expired: boolean } | null;
  provider: string | null;
  number: string | null;
  archived: boolean;
  folder: string;
  fileCount: number;
};
export type SummarySection = { title: string; items: SummaryItem[] };

/**
 * Sections du récapitulatif PDF (même organisation que le suivi) : licences, qualifications avec
 * leurs recyclages, formations, expérience par matériel, autres documents. Chaque élément indique
 * le dossier de ses fichiers dans le ZIP.
 */
export function buildSummary(snapshot: Snapshot, labels: BackupLabels, t: TFunction, fmt: Format): SummarySection[] {
  const fileCount = new Map<string, number>();
  for (const f of snapshot.files) fileCount.set(f.parent_id, (fileCount.get(f.parent_id) ?? 0) + 1);
  const families = effectiveFamilies(snapshot.family_prefs, snapshot.custom_families);
  const folderOf = folderResolver(snapshot, labels);

  const status = (expiresOn: string | null, archived: boolean) => {
    if (!expiresOn || archived) return null;
    const s = expiryStatus(expiresOn);
    return { label: t(s.label), expired: s.key === "expired" };
  };

  const empty = { detail: null, provider: null, number: null, date: null, expiry: null, status: null };

  const trainings = snapshot.certificates.filter((c) => c.qualification_id);
  const certificates = snapshot.certificates.filter((c) => !c.qualification_id);
  const certItem = (c: (typeof snapshot.certificates)[number], detail: string | null): SummaryItem => ({
    ...empty,
    title: c.title,
    detail,
    date: fmt.date(c.trained_on),
    expiry: fmt.date(c.expires_on),
    status: status(c.expires_on, Boolean(c.archived_at)),
    provider: c.provider,
    number: c.certificate_number,
    archived: Boolean(c.archived_at),
    folder: folderOf("certificates", c),
    fileCount: fileCount.get(c.id) ?? 0,
  });

  const licences: SummaryItem[] = snapshot.licences.map((l) => ({
    ...empty,
    title: l.licence_number,
    detail: [l.authority, l.categories.join(", ")].filter(Boolean).join(" · "),
    date: fmt.date(l.issued_on),
    expiry: fmt.date(l.expires_on),
    status: status(l.expires_on, false),
    archived: false,
    folder: folderOf("licences", l),
    fileCount: fileCount.get(l.id) ?? 0,
  }));

  const aprs: SummaryItem[] = snapshot.aprs_cards.map((a) => ({
    ...empty,
    title: a.card_number,
    detail: [a.organisation, a.categories.join(", "), a.scope].filter(Boolean).join(" · "),
    date: fmt.date(a.issued_on),
    expiry: fmt.date(a.expires_on),
    status: status(a.expires_on, Boolean(a.archived_at)),
    archived: Boolean(a.archived_at),
    folder: folderOf("aprs_cards", a),
    fileCount: fileCount.get(a.id) ?? 0,
  }));

  const qualifications: SummaryItem[] = snapshot.qualifications.flatMap((q) => [
    {
      ...empty,
      title: q.designation,
      detail: [t(QUALIFICATION_KINDS[q.kind]), q.manufacturer, q.categories.join(", ")].filter(Boolean).join(" · "),
      date: fmt.date(q.obtained_on),
      expiry: fmt.date(q.expires_on),
      status: status(q.expires_on, Boolean(q.archived_at)),
      archived: Boolean(q.archived_at),
      folder: folderOf("qualifications", q),
      fileCount: fileCount.get(q.id) ?? 0,
    },
    ...trainings.filter((c) => c.qualification_id === q.id).map((c) => certItem(c, `${t("Recyclage")} · ${q.designation}`)),
  ]);

  const formations = certificates.map((c) =>
    certItem(
      c,
      [
        t(CERTIFICATE_KINDS[c.kind]),
        c.family_ids
          .map((id) => families.find((f) => f.id === id)?.name)
          .filter((n): n is string => Boolean(n))
          .map((n) => t(n))
          .join(", "),
        c.level_label && t(c.level_label),
      ]
        .filter(Boolean)
        .join(" · "),
    ),
  );

  const materials = new Map(snapshot.materials.map((m) => [m.id, m]));
  const experience: SummaryItem[] = snapshot.experience_records.map((r) => {
    const m = materials.get(r.material_id);
    return {
      ...empty,
      title: m ? `${m.designation} - ${r.title}` : r.title,
      detail: [m && materialKindLabel(m, t), recordCategoryLabel(r.categories, null, t), r.employer, fmt.period(r.started_on, r.ended_on)].filter(Boolean).join(" · "),
      archived: Boolean(r.archived_at || m?.archived_at),
      folder: folderOf("experience_records", r),
      fileCount: fileCount.get(r.id) ?? 0,
    };
  });

  const others: SummaryItem[] = snapshot.other_documents.map((d) => ({
    ...empty,
    title: d.title,
    detail: [t(OTHER_DOCUMENT_CATEGORIES[d.category]), d.issuer].filter(Boolean).join(" · "),
    date: fmt.date(d.issued_on),
    expiry: fmt.date(d.expires_on),
    status: status(d.expires_on, Boolean(d.archived_at)),
    archived: Boolean(d.archived_at),
    folder: folderOf("other_documents", d),
    fileCount: fileCount.get(d.id) ?? 0,
  }));

  return [
    { title: labels.rubric.licences, items: licences },
    { title: labels.rubric.aprs_cards, items: aprs },
    { title: labels.rubric.qualifications, items: qualifications },
    { title: labels.rubric.certificates, items: formations },
    { title: labels.rubric.experience_records, items: experience },
    { title: labels.rubric.other_documents, items: others },
  ];
}
