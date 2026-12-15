import { router, useLocalSearchParams } from "expo-router";
import { Archive, ArchiveRestore, Pencil } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { CertificateCard } from "@/components/certificate-card";
import { Badge, Button, confirmDestructive, Details } from "@/components/dossier";
import { FilesSection } from "@/components/files-section";
import { NotFound } from "@/components/not-found";
import { Collapsible, EmptyStep, ExpandableCard, StatusLine, TimelineItem, TimelineTitle, TrackHeader } from "@/components/suivi";
import { AppText, Screen } from "@/components/ui";
import { useData, write } from "@/lib/db";
import { simplifyLicenceCategories } from "@/lib/dossier/categories";
import { QUALIFICATION_KINDS } from "@/lib/dossier/constants";
import { describeMonths, qualificationExpiryOf } from "@/lib/dossier/families";
import { certificateGroup, expiryStatus, STATUS_DISCLAIMER } from "@/lib/dossier/status";
import { removeRecord } from "@/lib/files/store";
import { useFormat, useT } from "@/lib/i18n/locale";
import { spacing } from "@/theme";
import { cloudDeleteNote } from "@/lib/cloud";

/**
 * Fiche d'une qualification (comme la version web) : l'état en un coup d'œil, puis la frise —
 * la qualification initiale, les recyclages actuels, les archives.
 */
export default function QualificationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const fmt = useFormat();
  const q = useData((r) => r.get("qualifications", id));
  const trainings = useData((r) => r.qualificationTrainings(id));
  const files = useData((r) => r.fileCounts());
  if (!q) return <NotFound />;

  const latest = trainings.find((c) => !c.archived_at);
  const expiresOn = qualificationExpiryOf(q, latest);
  const initialExpiresOn = qualificationExpiryOf(q, null);
  const status = expiryStatus(expiresOn);
  const current = trainings.filter((c) => certificateGroup(c) === "current");
  const archived = trainings.filter((c) => certificateGroup(c) !== "current");
  const cats = simplifyLicenceCategories(q.categories);
  const addHref = { pathname: "/dossier/qualifications/recyclage", params: { qualification: id } } as const;
  const card = (c: (typeof trainings)[number]) => (
    <CertificateCard c={c} editHref={{ pathname: "/dossier/qualifications/recyclage", params: { qualification: id, id: c.id } }} hasFile={files.has(c.id)} />
  );

  function remove() {
    confirmDestructive({
      title: t("Supprimer cette qualification ?"),
      message: t("La qualification, ses recyclages et tous leurs fichiers seront effacés de ce téléphone. Cette action est définitive.") + cloudDeleteNote(t),
      confirm: t("Supprimer"),
      cancel: t("Annuler"),
      onConfirm: () => {
        removeRecord("qualification", id);
        router.back();
      },
    });
  }

  return (
    <Screen back={t("Qualifications")}>
      <TrackHeader
        title={q.designation}
        edit={{ href: { pathname: "/dossier/qualifications/form", params: { id } }, label: t("Modifier la qualification") }}
        remove={{ label: t("Supprimer"), onPress: remove }}
        subtitle={[cats, t(QUALIFICATION_KINDS[q.kind]), q.manufacturer].filter(Boolean).join(" · ")}
        state={q.archived_at ? <Badge label={t("Archivée le {date}", { date: fmt.date(q.archived_at.slice(0, 10)) ?? "" })} tone="idle" /> : <StatusLine status={status} />}
        stateDetail={(expiresOn ? t("Échéance {date}", { date: fmt.date(expiresOn) ?? "" }) : t("Aucune échéance renseignée")) + (latest ? ` · ${t("dernier recyclage")}` : "")}
        stats={[
          latest ? { label: t("Dernier recyclage"), value: fmt.dateShort(latest.trained_on) ?? "—" } : { label: t("Obtenue"), value: fmt.dateShort(q.obtained_on) ?? "—" },
          { label: t("Périodicité"), value: q.recurrence_months ? t("{m} mois", { m: q.recurrence_months }) : "—" },
          { label: t("Recyclages"), value: String(trainings.length) },
        ]}
        action={q.archived_at ? null : { label: t("Ajouter un recyclage"), href: addHref }}
      />

      <TimelineTitle>{t("Historique")}</TimelineTitle>
      <View>
        <TimelineItem marker="initial">
          <ExpandableCard
            label={t("Détails et fichiers")}
            summary={
              <>
                <View style={styles.row}>
                  <AppText variant="label">{t("Qualification initiale")}</AppText>
                  {files.has(q.id) ? <Badge label={t("Fichier joint")} tone="ok" /> : <Badge label={t("Justificatif manquant")} tone="idle" />}
                </View>
                <AppText variant="small">
                  {q.obtained_on ? t("Obtenue le {date}", { date: fmt.date(q.obtained_on) ?? "" }) : t("Date d'obtention non renseignée")}
                  {initialExpiresOn ? ` · ${t("échéance {date}", { date: fmt.date(initialExpiresOn) ?? "" })}` : ""}
                </AppText>
              </>
            }>
            <FilesSection parentType="qualification" parentId={q.id} />
            <Button
              label={t("Modifier la qualification initiale")}
              variant="secondary"
              icon={Pencil}
              href={{ pathname: "/dossier/qualifications/form", params: { id } }}
            />
          </ExpandableCard>
        </TimelineItem>

        {current.length === 0 ? (
          <TimelineItem marker="empty">
            <EmptyStep title={t("Aucun recyclage en cours")} text={t("Ajoutez le dernier recyclage de cette qualification avec sa date d'échéance, si elle figure sur le certificat.")} />
          </TimelineItem>
        ) : (
          current.map((c) => (
            <TimelineItem key={c.id} marker="current">
              {card(c)}
            </TimelineItem>
          ))
        )}

        <TimelineItem marker="past" last>
          <Collapsible title={t("Archives")} count={archived.length}>
            {archived.length === 0 ? (
              <AppText variant="small">{t("Aucun recyclage archivé. Les recyclages remplacés ou archivés sont conservés ici.")}</AppText>
            ) : (
              archived.map((c) => <View key={c.id}>{card(c)}</View>)
            )}
          </Collapsible>
        </TimelineItem>
      </View>

      <Collapsible title={t("Informations")}>
        <Details
          rows={[
            [t("Type"), t(QUALIFICATION_KINDS[q.kind])],
            [t("Constructeur"), q.manufacturer],
            [t("Catégories"), q.categories.join(", ")],
            [t("Périodicité de recyclage"), q.recurrence_months ? describeMonths(q.recurrence_months, t) : t("Aucune périodicité paramétrée")],
            [t("Notes"), q.notes],
          ]}
        />
        <AppText variant="small">{t(STATUS_DISCLAIMER)}</AppText>
      </Collapsible>

      <View style={styles.actions}>
        <Button
          label={q.archived_at ? t("Restaurer") : t("Archiver")}
          variant="secondary"
          icon={q.archived_at ? ArchiveRestore : Archive}
          onPress={() => write((r) => r.setArchived("qualifications", id, !q.archived_at))}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  actions: { gap: spacing.sm },
});
