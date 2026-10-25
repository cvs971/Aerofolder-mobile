import { useLocalSearchParams } from "expo-router";

import { Badge, Details, ExpiryBadge, useExpiryText } from "@/components/dossier";
import { FilesSection } from "@/components/files-section";
import { NotFound } from "@/components/not-found";
import { RecordActions, useRemoveRecord } from "@/components/record";
import { AppText, Screen } from "@/components/ui";
import { useData } from "@/lib/db";
import { useFormat, useT } from "@/lib/i18n/locale";

export default function LicenceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const remove = useRemoveRecord("licence", id);
  const fmt = useFormat();
  const expiry = useExpiryText();
  const l = useData((r) => r.get("licences", id));
  if (!l) return <NotFound />;

  return (
    <Screen title={l.licence_number} back={t("Licence")} edit={{ href: { pathname: "/dossier/licences/form", params: { id: l.id } }, label: t("Modifier la licence") }} remove={remove}>
      {l.archived_at ? <Badge label={t("Archivée le {date}", { date: fmt.date(l.archived_at.slice(0, 10)) ?? "" })} tone="idle" /> : <ExpiryBadge expiresOn={l.expires_on} />}
      <Details
        rows={[
          [t("Numéro de licence"), l.licence_number],
          [t("Autorité de délivrance"), l.authority],
          [t("Catégories"), l.categories.join(", ")],
          [t("Délivrée le"), fmt.date(l.issued_on)],
          [t("Échéance"), expiry(l.expires_on)],
          [t("Limitations"), l.limitations],
          [t("Notes"), l.notes],
        ]}
      />
      <FilesSection parentType="licence" parentId={l.id} />
      <RecordActions table="licences" id={l.id} archived={Boolean(l.archived_at)} />
      <AppText variant="small">{t("Mise à jour le {date}", { date: fmt.dateShort(l.updated_at) ?? "" })}</AppText>
    </Screen>
  );
}
