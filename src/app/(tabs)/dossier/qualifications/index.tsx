import { ShieldCheck } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Badge, Button, EmptyState, ListItem } from "@/components/dossier";
import { ItemFiles } from "@/components/files-section";
import { AppText, Card, Screen, SectionTitle } from "@/components/ui";
import { useData } from "@/lib/db";
import { QUALIFICATION_GROUP_LABELS, QUALIFICATION_KINDS, type QualificationKind } from "@/lib/dossier/constants";
import { expiryStatus, STATUS_DISCLAIMER } from "@/lib/dossier/status";
import { useT } from "@/lib/i18n/locale";
import { spacing } from "@/theme";

/** Qualifications par type, comme la version web : liste épurée, seul un badge rouge signale une expiration. */
export default function QualificationsScreen() {
  const t = useT();
  const [showArchived, setShowArchived] = useState(false);
  const active = useData((r) => r.list("qualifications", { archived: false }).map((q) => ({ q, expiresOn: r.qualificationExpiry(q) })));
  const archived = useData((r) => r.list("qualifications", { archived: true }).map((q) => ({ q, expiresOn: r.qualificationExpiry(q) })));
  const items = showArchived ? archived : active;
  const groups = (Object.keys(QUALIFICATION_KINDS) as QualificationKind[]).map((kind) => ({ kind, items: items.filter((i) => i.q.kind === kind) })).filter((g) => g.items.length > 0);

  return (
    <Screen
      title={showArchived ? t("Qualifications archivées") : t("Qualifications")}
      subtitle={t("Vos qualifications par type d'aéronef ou de moteur, avec leur justificatif.")}
      back={t("Mon dossier")}
      action={showArchived ? null : { label: t("Ajouter une qualification"), href: "/dossier/qualifications/form" }}>

      {groups.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title={showArchived ? t("Aucune qualification archivée") : t("Aucune qualification enregistrée")}
          text={
            showArchived
              ? t("Les qualifications archivées restent conservées et apparaissent ici.")
              : t("Enregistrez vos qualifications par type d'aéronef ou de moteur, avec leur justificatif.")
          }
        />
      ) : (
        groups.map(({ kind, items: list }) => (
          <View key={kind} style={styles.group}>
            <SectionTitle>{t(QUALIFICATION_GROUP_LABELS[kind])}</SectionTitle>
            <Card>
              {list.map(({ q, expiresOn }, i) => (
                <ListItem
                  key={q.id}
                  href={{ pathname: "/dossier/qualifications/[id]", params: { id: q.id } }}
                  title={q.designation}
                  subtitle={[q.manufacturer, q.categories.length ? q.categories.join(", ") : null].filter(Boolean).join(" · ") || t("Aucune précision")}
                  badge={expiryStatus(expiresOn).key === "expired" ? <Badge label={t("Expiré")} tone="expired" /> : undefined}
                  footer={<ItemFiles parentType="qualification" parentIds={[q.id]} />}
                  last={i === list.length - 1}
                />
              ))}
            </Card>
          </View>
        ))
      )}

      <Button
        variant="secondary"
        label={showArchived ? t("Revenir aux qualifications") : t("Voir les qualifications archivées ({n})", { n: archived.length })}
        onPress={() => setShowArchived((s) => !s)}
      />
      <AppText variant="small">
        {t("Les qualifications saisies ici sont personnelles : elles restent distinctes des autorisations délivrées par un organisme.")} {t(STATUS_DISCLAIMER)}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
});
