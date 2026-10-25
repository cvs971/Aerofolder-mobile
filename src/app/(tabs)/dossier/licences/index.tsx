import { IdCard } from "lucide-react-native";
import { useState } from "react";

import { AddButton, Badge, Button, EmptyState, ExpiryBadge, ListItem, useExpiryText } from "@/components/dossier";
import { ItemFiles } from "@/components/files-section";
import { Card, Screen, SectionTitle } from "@/components/ui";
import { useData } from "@/lib/db";
import { useFormat, useT } from "@/lib/i18n/locale";

export default function LicencesScreen() {
  const t = useT();
  const fmt = useFormat();
  const expiry = useExpiryText();
  const [showArchived, setShowArchived] = useState(false);
  const active = useData((r) => r.list("licences", { archived: false }));
  const archived = useData((r) => r.list("licences", { archived: true }));
  const licences = showArchived ? archived : active;

  return (
    <Screen
      title={t("Licence")}
      subtitle={t("Votre licence Part-66, ses catégories et son justificatif.")}
      back={t("Mon dossier")}
      action={showArchived ? null : { label: t("Ajouter une licence"), href: "/dossier/licences/form" }}>
      {licences.length === 0 ? (
        showArchived ? (
          <EmptyState icon={IdCard} title={t("Aucune licence archivée")} text={t("Une licence archivée, par exemple après un renouvellement, reste conservée et consultable ici.")} />
        ) : (
          <EmptyState
            icon={IdCard}
            title={t("Aucune licence")}
            text={t("Ajoutez votre licence Part-66 : numéro, autorité, catégories et une photo du document.")}
            action={<AddButton label={t("Ajouter ma licence")} href="/dossier/licences/form" />}
          />
        )
      ) : (
        <>
          {showArchived ? <SectionTitle>{t("Archives")}</SectionTitle> : null}
          <Card>
            {licences.map((l, i) => (
              <ListItem
                key={l.id}
                href={{ pathname: "/dossier/licences/[id]", params: { id: l.id } }}
                title={l.licence_number}
                subtitle={[l.authority, l.categories.join(", "), expiry(l.expires_on)].filter(Boolean).join(" · ")}
                badge={
                  l.archived_at ? <Badge label={t("Archivée le {date}", { date: fmt.date(l.archived_at.slice(0, 10)) ?? "" })} tone="idle" /> : <ExpiryBadge expiresOn={l.expires_on} />
                }
                footer={<ItemFiles parentType="licence" parentIds={[l.id]} />}
                last={i === licences.length - 1}
              />
            ))}
          </Card>
        </>
      )}
      <Button
        variant="secondary"
        label={showArchived ? t("Revenir aux licences") : t("Voir les archives ({n})", { n: archived.length })}
        onPress={() => setShowArchived((s) => !s)}
      />
    </Screen>
  );
}
