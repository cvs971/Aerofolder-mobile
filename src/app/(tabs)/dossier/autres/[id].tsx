import { useLocalSearchParams } from "expo-router";

import { Badge, Details, ExpiryBadge, useExpiryText } from "@/components/dossier";
import { FilesSection } from "@/components/files-section";
import { NotFound } from "@/components/not-found";
import { RecordActions, useRemoveRecord } from "@/components/record";
import { Screen } from "@/components/ui";
import { useData } from "@/lib/db";
import { OTHER_DOCUMENT_CATEGORIES } from "@/lib/dossier/constants";
import { useFormat, useT } from "@/lib/i18n/locale";

export default function OtherDocumentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const remove = useRemoveRecord("other_document", id);
  const fmt = useFormat();
  const expiry = useExpiryText();
  const d = useData((r) => r.get("other_documents", id));
  if (!d) return <NotFound />;

  return (
    <Screen title={d.title} back={t("Autres documents")} edit={{ href: { pathname: "/dossier/autres/form", params: { id: d.id } }, label: t("Modifier le document") }} remove={remove}>
      {d.archived_at ? <Badge label={t("Archivé")} tone="idle" /> : d.expires_on ? <ExpiryBadge expiresOn={d.expires_on} /> : null}
      <Details
        rows={[
          [t("Catégorie"), t(OTHER_DOCUMENT_CATEGORIES[d.category])],
          [t("Émetteur"), d.issuer],
          [t("Délivré le"), fmt.date(d.issued_on)],
          [t("Échéance"), expiry(d.expires_on)],
          [t("Notes"), d.notes],
        ]}
      />
      <FilesSection parentType="other_document" parentId={d.id} />
      <RecordActions
        table="other_documents"
        id={d.id}
        archived={Boolean(d.archived_at)}
      />
    </Screen>
  );
}
