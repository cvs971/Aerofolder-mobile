import { ChevronRight, CloudUpload, Mail } from "lucide-react-native";
import { StyleSheet } from "react-native";

import { AttentionList } from "@/components/attention";
import { Button } from "@/components/dossier";
import { RUBRICS } from "@/components/rubrics";
import { AppText, Card, PressableLink, Row, RubricIcon, Screen, SectionTitle } from "@/components/ui";
import { useData } from "@/lib/db";
import type { TableName } from "@/lib/db/repo";
import { STATUS_DISCLAIMER } from "@/lib/dossier/status";
import { useFormat, useT } from "@/lib/i18n/locale";
import { colors } from "@/theme";

/** Mon dossier : les rubriques avec leur synthèse, puis « À traiter ». */
export default function DossierScreen() {
  const t = useT();
  const fmt = useFormat();
  const s = useData((r) => r.summary());
  const attention = useData((r) => r.attention());
  const p = fmt.plural;

  const lines: Record<TableName | "experience_records", { empty: boolean; detail: string; extra: string | null }> = {
    licences: {
      empty: s.licences === 0,
      detail: p(s.licences, "licence", "licences"),
      extra: s.nextLicenceExpiry ? t("Prochaine échéance de licence : {date}", { date: fmt.date(s.nextLicenceExpiry) ?? "" }) : null,
    },
    aprs_cards: { empty: s.aprs === 0, detail: p(s.aprs, "carte", "cartes"), extra: null },
    qualifications: { empty: s.qualifications === 0, detail: p(s.qualifications, "qualification", "qualifications"), extra: null },
    certificates: {
      empty: s.certificates === 0,
      detail: `${p(s.certificates, "certificat", "certificats")} · ${p(s.visibleFamilies, "famille affichée", "familles affichées")}`,
      extra: s.certificates ? `${p(s.initial, "initiale", "initiales")} · ${p(s.current, "recyclage actuel", "recyclages actuels")} · ${p(s.archive, "archive", "archives")}` : null,
    },
    materials: {
      empty: s.materials === 0 && s.records === 0,
      detail: `${p(s.materials, "matériel", "matériels")} · ${p(s.records, "justificatif", "justificatifs")}`,
      extra: s.recordsWithoutFile > 0 ? p(s.recordsWithoutFile, "justificatif sans fichier", "justificatifs sans fichier") : null,
    },
    experience_records: { empty: true, detail: "", extra: null },
    other_documents: { empty: s.others === 0, detail: p(s.others, "document", "documents"), extra: null },
  };

  return (
    <Screen
      title={t("Mon dossier")}
      subtitle={t("Synthèse de votre profil et de vos documents.")}
      action={{ label: t("Envoyer des documents"), href: "/envoyer", icon: Mail }}>

      <SectionTitle>{t("Rubriques")}</SectionTitle>
      <Card>
        {RUBRICS.map((r, i) => {
          const l = lines[r.table];
          return (
            <PressableLink key={r.id} href={r.href} style={({ pressed }) => pressed && styles.pressed}>
              <Row
                last={i === RUBRICS.length - 1}
                leading={<RubricIcon icon={r.icon} rubric={r.id} />}
                title={t(r.label)}
                detail={[l.empty ? t("Aucun élément enregistré") : l.detail, l.extra].filter(Boolean).join("\n")}
                trailing={<ChevronRight size={18} color={colors.mist300} />}
              />
            </PressableLink>
          );
        })}
      </Card>

      <SectionTitle>{t("À traiter")}</SectionTitle>
      {attention.length === 0 ? (
        <Card>
          <AppText variant="muted">
            {s.filled === 0 ? t("Rien à traiter pour l'instant : votre dossier est vide.") : t("Rien à signaler d'après les dates saisies et les justificatifs joints.")}
          </AppText>
        </Card>
      ) : (
        <AttentionList items={attention} />
      )}

      <Button label={t("Sauvegarder (ZIP)")} variant="secondary" icon={CloudUpload} href="/compte/sauvegarde" />
      <AppText variant="small">{t(STATUS_DISCLAIMER)}</AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
});
