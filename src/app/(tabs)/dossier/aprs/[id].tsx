import { useLocalSearchParams } from "expo-router";

import { Badge, Details, ExpiryBadge, useExpiryText } from "@/components/dossier";
import { FilesSection } from "@/components/files-section";
import { NotFound } from "@/components/not-found";
import { RecordActions, useRemoveRecord } from "@/components/record";
import { AppText, Screen } from "@/components/ui";
import { useData } from "@/lib/db";
import { useFormat, useT } from "@/lib/i18n/locale";

export default function AprsCardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const remove = useRemoveRecord("aprs", id);
  const fmt = useFormat();
  const expiry = useExpiryText();
  const a = useData((r) => r.get("aprs_cards", id));
  if (!a) return <NotFound />;

  return (
    <Screen title={a.card_number} back={t("Carte APRS")} edit={{ href: { pathname: "/dossier/aprs/form", params: { id: a.id } }, label: t("Modifier la carte APRS") }} remove={remove}>
      {a.archived_at ? <Badge label={t("Archivée le {date}", { date: fmt.date(a.archived_at.slice(0, 10)) ?? "" })} tone="idle" /> : <ExpiryBadge expiresOn={a.expires_on} />}
      <Details
        rows={[
          [t("Numéro de carte"), a.card_number],
          [t("Organisme de maintenance"), a.organisation],
          [t("Catégories"), a.categories.join(", ")],
          [t("Portée"), a.scope],
          [t("Délivrée le"), fmt.date(a.issued_on)],
          [t("Échéance"), expiry(a.expires_on)],
          [t("Notes"), a.notes],
        ]}
      />
      <FilesSection parentType="aprs" parentId={a.id} />
      <RecordActions table="aprs_cards" id={a.id} archived={Boolean(a.archived_at)} />
      <AppText variant="small">{t("Mise à jour le {date}", { date: fmt.dateShort(a.updated_at) ?? "" })}</AppText>
    </Screen>
  );
}
