import { FileText } from "lucide-react-native";
import { useState } from "react";

import { AddButton, Button, EmptyState, ExpiryBadge, ListItem, useExpiryText } from "@/components/dossier";
import { ItemFiles } from "@/components/files-section";
import { Card, Screen, SectionTitle } from "@/components/ui";
import { useData } from "@/lib/db";
import { OTHER_DOCUMENT_CATEGORIES } from "@/lib/dossier/constants";
import { useT } from "@/lib/i18n/locale";

export default function OtherDocumentsScreen() {
  const t = useT();
  const expiry = useExpiryText();
  const [showArchived, setShowArchived] = useState(false);
  const active = useData((r) => r.list("other_documents", { archived: false }));
  const archived = useData((r) => r.list("other_documents", { archived: true }));
  const list = showArchived ? archived : active;

  return (
    <Screen
      title={t("Autres documents")}
      subtitle={t("Pièces d'identité, diplômes, CV, attestations.")}
      back={t("Mon dossier")}
      action={showArchived ? null : { label: t("Ajouter un document"), href: "/dossier/autres/form" }}>
      {active.length === 0 && !showArchived ? (
        <EmptyState
          icon={FileText}
          title={t("Aucun document")}
          text={t("Pièce d'identité, passeport, diplômes, CV, attestations : tout ce qui complète votre dossier.")}
          action={<AddButton label={t("Ajouter un document")} href="/dossier/autres/form" />}
        />
      ) : (
        <>
          {showArchived ? <SectionTitle>{t("Archives")}</SectionTitle> : null}
          <Card>
            {list.map((d, i) => (
              <ListItem
                key={d.id}
                href={{ pathname: "/dossier/autres/[id]", params: { id: d.id } }}
                title={d.title}
                subtitle={[t(OTHER_DOCUMENT_CATEGORIES[d.category]), d.issuer, expiry(d.expires_on)].filter(Boolean).join(" · ")}
                badge={d.expires_on ? <ExpiryBadge expiresOn={d.expires_on} /> : undefined}
                footer={<ItemFiles parentType="other_document" parentIds={[d.id]} />}
                last={i === list.length - 1}
              />
            ))}
          </Card>
        </>
      )}
      <Button
        variant="secondary"
        label={showArchived ? t("Voir les documents en cours") : t("Voir les archives ({n})", { n: archived.length })}
        onPress={() => setShowArchived((s) => !s)}
      />
    </Screen>
  );
}
