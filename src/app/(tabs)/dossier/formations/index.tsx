import { Archive, GraduationCap, SlidersHorizontal } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { archiveLabel } from "@/components/certificate-card";
import { Badge, Button, cellState, EmptyState, ListItem } from "@/components/dossier";
import { ItemFiles } from "@/components/files-section";
import { Collapsible } from "@/components/suivi";
import { AppText, Card, Screen, SectionTitle } from "@/components/ui";
import { useData } from "@/lib/db";
import { familyExpiry } from "@/lib/dossier/families";
import { certificateGroup, expiryStatus, STATUS_DISCLAIMER } from "@/lib/dossier/status";
import { useFormat, useT } from "@/lib/i18n/locale";
import { spacing } from "@/theme";

/**
 * Formations, comme la version web : la liste des familles affichées. On ouvre une famille pour voir
 * sa formation initiale, ses recyclages actuels et ses archives. Seul un badge rouge signale une expiration.
 */
export default function FormationsScreen() {
  const t = useT();
  const fmt = useFormat();
  const families = useData((r) => r.families());
  const stats = useData((r) => r.familyStats());
  const visible = families.filter((f) => f.visible);
  const hiddenWithCerts = families.filter((f) => !f.visible && (stats.get(f.id)?.total ?? 0) > 0);
  const [showArchived, setShowArchived] = useState(false);
  const archived = useData((r) => r.trainingCertificates().filter((c) => certificateGroup(c) === "archive"));

  if (showArchived) {
    return (
      <Screen title={t("Formations archivées")} subtitle={t("Recyclages archivés ou remplacés : conservés et consultables.")} back={t("Mon dossier")}>
        {archived.length === 0 ? (
          <EmptyState icon={Archive} title={t("Aucune archive")} text={t("Un recyclage remplacé par un plus récent ou archivé apparaîtra ici.")} />
        ) : (
          <Card>
            {archived.map((c, i) => (
              <ListItem
                key={c.id}
                href={{ pathname: "/dossier/formations/[id]", params: { id: c.id } }}
                title={c.title}
                subtitle={[c.provider, fmt.date(c.trained_on)].filter(Boolean).join(" · ")}
                badge={<Badge label={t(archiveLabel(c))} tone="idle" />}
                footer={<ItemFiles parentType="certificate" parentIds={[c.id]} />}
                last={i === archived.length - 1}
              />
            ))}
          </Card>
        )}
        <Button variant="secondary" label={t("Revenir aux formations")} onPress={() => setShowArchived(false)} />
      </Screen>
    );
  }

  return (
    <Screen
      title={t("Formations")}
      subtitle={t("Ouvrez une famille pour voir sa formation initiale, ses recyclages actuels et ses archives.")}
      back={t("Mon dossier")}
      action={{ label: t("Ajouter un certificat"), href: "/dossier/formations/form" }}>

      <View style={styles.head}>
        <SectionTitle>{t("Mes familles")}</SectionTitle>
      </View>
      {visible.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title={t("Aucune famille affichée")}
          text={t(
            "Choisissez les familles utiles à votre poste. Le catalogue est une liste de choix : ce ne sont pas des formations obligatoires pour tous les techniciens.",
          )}
        />
      ) : (
        <Card>
          {visible.map((f, i) => {
            const s = stats.get(f.id);
            // Même règle que les qualifications : recyclage en cours, sinon formation initiale.
            const due = s ? familyExpiry(s.certs, f.recurrenceMonths) : null;
            const st = due?.source ? expiryStatus(due.expiresOn) : null;
            const alert = st && (st.key === "expired" || st.key === "urgent" || st.key === "renew") ? st : null;
            return (
              <ListItem
                key={f.id}
                href={{ pathname: "/dossier/formations/famille/[id]", params: { id: f.id } }}
                title={t(f.name)}
                state={cellState(st)}
                subtitle={
                  // Dès qu'il existe, le recyclage en cours fait foi (date et échéance) ; sinon, la formation initiale.
                  !s
                    ? t("Aucun certificat")
                    : [
                        due?.source === "recurrent" && s.latest
                          ? t("Dernier recyclage le {date}", { date: fmt.date(s.latest.trained_on) ?? "" })
                          : s.initialOn
                            ? t("Initiale le {date}", { date: fmt.date(s.initialOn) ?? "" })
                            : t("Initiale non datée"),
                        due?.expiresOn ? t("échéance {date}", { date: fmt.date(due.expiresOn) ?? "" }) : null,
                        due?.source === "recurrent" && s.initialOn ? t("initiale le {date}", { date: fmt.date(s.initialOn) ?? "" }) : null,
                        s.archive > 0 ? fmt.plural(s.archive, "archive", "archives") : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                }
                badge={
                  alert ? (
                    <View style={styles.badges}>
                      {/* Ligne rouge : le badge dit pourquoi (Expiré, Urgent, À renouveler). */}
                      {alert ? <Badge label={t(alert.label)} tone={alert.tone} /> : null}
                    </View>
                  ) : undefined
                }
                last={i === visible.length - 1}
              />
            );
          })}
        </Card>
      )}
      <Button variant="secondary" icon={SlidersHorizontal} label={t("Choisir les familles")} href="/dossier/formations/familles" />
      <Button variant="secondary" icon={Archive} label={t("Voir les archives ({n})", { n: archived.length })} onPress={() => setShowArchived(true)} />

      {hiddenWithCerts.length > 0 ? (
        <Collapsible title={t("Familles masquées contenant des certificats")} count={hiddenWithCerts.length}>
          <Card>
            {hiddenWithCerts.map((f, i) => (
              <ListItem
                key={f.id}
                href={{ pathname: "/dossier/formations/famille/[id]", params: { id: f.id } }}
                title={t(f.name)}
                subtitle={fmt.plural(stats.get(f.id)?.total ?? 0, "certificat conservé", "certificats conservés")}
                last={i === hiddenWithCerts.length - 1}
              />
            ))}
          </Card>
        </Collapsible>
      ) : null}

      <AppText variant="small">
        {t("Masquer une famille ne supprime jamais ses certificats.")} {t(STATUS_DISCLAIMER)}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { marginTop: spacing.sm },
  badges: { flexDirection: "row", gap: 6 },
});
