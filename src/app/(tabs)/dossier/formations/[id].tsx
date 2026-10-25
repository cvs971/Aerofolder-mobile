import { useLocalSearchParams } from "expo-router";

import { Badge, Details, ExpiryBadge, useExpiryText } from "@/components/dossier";
import { FilesSection } from "@/components/files-section";
import { NotFound } from "@/components/not-found";
import { RecordActions, useRemoveRecord } from "@/components/record";
import { AppText, Screen } from "@/components/ui";
import { useData } from "@/lib/db";
import { CERTIFICATE_KINDS } from "@/lib/dossier/constants";
import { effectiveFamilies } from "@/lib/dossier/families";
import { STATUS_DISCLAIMER } from "@/lib/dossier/status";
import { useFormat, useT } from "@/lib/i18n/locale";

export default function CertificateScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const remove = useRemoveRecord("certificate", id);
  const fmt = useFormat();
  const expiry = useExpiryText();
  const c = useData((r) => r.get("certificates", id));
  const families = useData((r) => effectiveFamilies(r.familyPrefs(), r.customFamilies()));
  if (!c) return <NotFound />;

  const names = c.family_ids.map((fid) => families.find((f) => f.id === fid)).filter((f) => f !== undefined).map((f) => t(f.name));

  return (
    <Screen title={c.title} back={t("Formations")} edit={{ href: { pathname: "/dossier/formations/form", params: { id: c.id } }, label: t("Modifier le certificat") }} remove={remove}>
      {c.archived_at ? (
        <Badge label={t(c.archive_reason === "replaced" ? "Remplacé par un recyclage plus récent" : "Archivé")} tone="idle" />
      ) : (
        <ExpiryBadge expiresOn={c.expires_on} />
      )}
      <Details
        rows={[
          [t("Familles"), names.join(", ")],
          [t("Type"), t(CERTIFICATE_KINDS[c.kind])],
          [t("Organisme de formation"), c.provider],
          [t("Date de formation"), fmt.date(c.trained_on)],
          [t("Échéance"), expiry(c.expires_on)],
          [t("Niveau"), c.level_label ? t(c.level_label) : null],
          [t("Numéro de certificat"), c.certificate_number],
          [t("Notes"), c.notes],
        ]}
      />
      <FilesSection parentType="certificate" parentId={c.id} />
      <RecordActions
        table="certificates"
        id={c.id}
        archived={Boolean(c.archived_at)}
        canArchive={c.kind === "recurrent"}
      />
      <AppText variant="small">{t(STATUS_DISCLAIMER)}</AppText>
    </Screen>
  );
}
