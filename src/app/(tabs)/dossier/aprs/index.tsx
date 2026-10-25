import { BadgeCheck } from "lucide-react-native";
import { useState } from "react";

import { AddButton, Badge, Button, EmptyState, ExpiryBadge, ListItem, useExpiryText } from "@/components/dossier";
import { ItemFiles } from "@/components/files-section";
import { Card, Screen, SectionTitle } from "@/components/ui";
import { useData } from "@/lib/db";
import { simplifyLicenceCategories } from "@/lib/dossier/categories";
import { useFormat, useT } from "@/lib/i18n/locale";

/** Cartes APRS (approbation pour remise en service) : en cours, puis archives. */
export default function AprsCardsScreen() {
  const t = useT();
  const fmt = useFormat();
  const expiry = useExpiryText();
  const [showArchived, setShowArchived] = useState(false);
  const active = useData((r) => r.list("aprs_cards", { archived: false }));
  const archived = useData((r) => r.list("aprs_cards", { archived: true }));
  const cards = showArchived ? archived : active;

  return (
    <Screen
      title={t("Carte APRS")}
      subtitle={t("Votre approbation pour remise en service, délivrée par l'organisme de maintenance.")}
      back={t("Mon dossier")}
      action={showArchived ? null : { label: t("Ajouter une carte APRS"), href: "/dossier/aprs/form" }}>
      {cards.length === 0 ? (
        showArchived ? (
          <EmptyState icon={BadgeCheck} title={t("Aucune carte archivée")} text={t("Une carte archivée, par exemple après un changement d'employeur, reste conservée et consultable ici.")} />
        ) : (
          <EmptyState
            icon={BadgeCheck}
            title={t("Aucune carte APRS")}
            text={t("Ajoutez votre carte APRS : numéro, organisme, catégories, portée et une photo de la carte.")}
            action={<AddButton label={t("Ajouter ma carte APRS")} href="/dossier/aprs/form" />}
          />
        )
      ) : (
        <>
          {showArchived ? <SectionTitle>{t("Archives")}</SectionTitle> : null}
          <Card>
            {cards.map((a, i) => (
              <ListItem
                key={a.id}
                href={{ pathname: "/dossier/aprs/[id]", params: { id: a.id } }}
                title={a.card_number}
                subtitle={[a.organisation, simplifyLicenceCategories(a.categories), expiry(a.expires_on)].filter(Boolean).join(" · ")}
                badge={
                  a.archived_at ? <Badge label={t("Archivée le {date}", { date: fmt.date(a.archived_at.slice(0, 10)) ?? "" })} tone="idle" /> : <ExpiryBadge expiresOn={a.expires_on} />
                }
                footer={<ItemFiles parentType="aprs" parentIds={[a.id]} />}
                last={i === cards.length - 1}
              />
            ))}
          </Card>
        </>
      )}
      <Button
        variant="secondary"
        label={showArchived ? t("Revenir aux cartes en cours") : t("Voir les archives ({n})", { n: archived.length })}
        onPress={() => setShowArchived((s) => !s)}
      />
    </Screen>
  );
}
