import { router, useLocalSearchParams } from "expo-router";
import { Archive, ArchiveRestore, Pencil, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Badge, Button, confirmDestructive, Details } from "@/components/dossier";
import { FilesSection } from "@/components/files-section";
import { FilterTabs } from "@/components/filters";
import { NotFound } from "@/components/not-found";
import { Collapsible, EmptyStep, ExpandableCard, MetaLine, TimelineItem, TimelineTitle, TrackHeader } from "@/components/suivi";
import { AppText, Screen } from "@/components/ui";
import { useData, write } from "@/lib/db";
import { CATEGORY_CHOICES, categoryLabel, matchesCategoryFilter, recordCategoryLabel, type CategoryFilter } from "@/lib/dossier/categories";
import { materialKindLabel } from "@/lib/dossier/constants";
import type { ExperienceRecord } from "@/lib/dossier/model";
import { deleteStored, removeRecord } from "@/lib/files/store";
import { useFormat, useT } from "@/lib/i18n/locale";
import { spacing } from "@/theme";
import { cloudDeleteNote } from "@/lib/cloud";

/**
 * Fiche d'un matériel (comme la version web) : un en-tête qui résume l'expérience, puis la frise des
 * justificatifs, du plus récent au plus ancien, et les archives repliées.
 */
export default function MaterialScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const fmt = useFormat();
  const material = useData((r) => r.get("materials", id));
  const all = useData((r) => r.materialRecords(id));
  const files = useData((r) => r.fileCounts());
  const [category, setCategory] = useState<CategoryFilter>("");
  if (!material) return <NotFound />;

  const active = all.filter((r) => !r.archived_at);
  const archived = all.filter((r) => r.archived_at);
  // Le filtre ne porte que sur la frise ; l'en-tête résume toujours tous les justificatifs actifs.
  const shownActive = active.filter((r) => matchesCategoryFilter(r.categories, category));
  const shownArchived = archived.filter((r) => matchesCategoryFilter(r.categories, category));
  const dates = active.flatMap((r) => [r.started_on, r.ended_on]).filter((d): d is string => Boolean(d)).sort();
  const ongoing = active.some((r) => r.started_on && !r.ended_on);
  const span = dates.length > 0 ? fmt.period(dates[0]!, ongoing ? null : dates[dates.length - 1]!) : null;
  const missing = active.filter((r) => !files.has(r.id)).length;
  const categories = active.flatMap((r) => r.categories).filter((c) => c !== "other");
  const title = [material.designation, material.variant].filter(Boolean).join(" · ");

  const recordCard = (r: ExperienceRecord) => {
    const inArchive = Boolean(r.archived_at);
    const hasFile = files.has(r.id);
    return (
      <ExpandableCard
        label={t("Détails et fichiers")}
        summary={
          <>
            <View style={styles.row}>
              <AppText variant="label" style={styles.shrink}>
                {r.title}
              </AppText>
              <Badge label={recordCategoryLabel(r.categories, null, t)} tone="watch" />
              {inArchive ? <Badge label={t("Archivé le {date}", { date: fmt.date(r.archived_at!.slice(0, 10)) ?? "" })} tone="idle" /> : null}
            </View>
            <MetaLine parts={[fmt.period(r.started_on, r.ended_on) ?? t("Période non renseignée"), r.employer]} hasFile={hasFile} />
            {!inArchive && !hasFile ? <Badge label={t("Justificatif manquant")} tone="idle" /> : null}
          </>
        }>
        <Details
          rows={[
            [t("Période"), fmt.period(r.started_on, r.ended_on) ?? t("Période non renseignée")],
            [t("Employeur ou organisme"), r.employer],
            [t("Catégorie"), recordCategoryLabel(r.categories, null, t)],
            [t("Notes"), r.notes],
          ]}
        />
        <FilesSection parentType="experience" parentId={r.id} />
        <View style={styles.actions}>
          <Button label={t("Modifier")} variant="secondary" icon={Pencil} href={{ pathname: "/dossier/experience/justificatif", params: { id: r.id } }} />
          <Button
            label={inArchive ? t("Restaurer") : t("Archiver")}
            variant="secondary"
            icon={inArchive ? ArchiveRestore : Archive}
            onPress={() => write((repo) => repo.setArchived("experience_records", r.id, !inArchive))}
          />
          <Button
            label={t("Supprimer")}
            variant="danger"
            icon={Trash2}
            onPress={() =>
              confirmDestructive({
                title: t("Supprimer ce justificatif ?"),
                message: t("Le justificatif et ses fichiers seront effacés de ce téléphone. Cette action est définitive.") + cloudDeleteNote(t),
                confirm: t("Supprimer"),
                cancel: t("Annuler"),
                onConfirm: () => removeRecord("experience", r.id),
              })
            }
          />
        </View>
      </ExpandableCard>
    );
  };

  function removeMaterial() {
    confirmDestructive({
      title: t("Supprimer ce matériel ?"),
      message: t("Le matériel, ses justificatifs et tous leurs fichiers seront effacés de ce téléphone. Cette action est définitive.") + cloudDeleteNote(t),
      confirm: t("Supprimer"),
      cancel: t("Annuler"),
      onConfirm: () => {
        deleteStored(write((r) => r.removeMaterial(id)));
        router.back();
      },
    });
  }

  return (
    <Screen back={t("Expérience")}>
      {material.archived_at ? (
        <AppText variant="small">
          {t("Archivé le {date}", { date: fmt.date(material.archived_at.slice(0, 10)) ?? "" })}. {t("Ses justificatifs sont conservés.")}
        </AppText>
      ) : null}

      <TrackHeader
        title={title}
        edit={{ href: { pathname: "/dossier/experience/materiel/form", params: { id } }, label: t("Modifier le matériel") }}
        remove={{ label: t("Supprimer"), onPress: removeMaterial }}
        subtitle={[materialKindLabel(material, t), material.manufacturer].filter(Boolean).join(" · ")}
        state={<AppText style={styles.state}>{active.length > 0 ? fmt.plural(active.length, "justificatif", "justificatifs") : t("Aucun justificatif")}</AppText>}
        stateDetail={(span ?? t("Période non renseignée")) + (missing > 0 ? ` · ${fmt.plural(missing, "justificatif sans fichier", "justificatifs sans fichier")}` : "")}
        stats={[
          { label: t("Justificatifs"), value: String(active.length) },
          { label: t("Depuis"), value: dates[0]?.slice(0, 4) ?? "—" },
          { label: t("Catégorie"), value: categories.length > 0 ? categoryLabel(categories, t) : "—" },
        ]}
        action={material.archived_at ? null : { label: t("Ajouter un justificatif"), href: { pathname: "/dossier/experience/justificatif", params: { materiel: id } } }}
      />

      <TimelineTitle>{t("Historique")}</TimelineTitle>
      {all.length > 0 ? (
        <FilterTabs
          options={[{ value: "" as CategoryFilter, label: t("Tous") }, ...CATEGORY_CHOICES.map((c) => ({ value: c.value as CategoryFilter, label: c.label }))]}
          value={category}
          onChange={setCategory}
        />
      ) : null}
      <View>
        {shownActive.length === 0 ? (
          <TimelineItem marker="empty">
            <EmptyStep title={t("Aucun justificatif")} text={t("Ajoutez une attestation, un relevé ou tout document qui prouve votre expérience sur ce matériel.")} />
          </TimelineItem>
        ) : (
          shownActive.map((r) => (
            <TimelineItem key={r.id} marker="entry">
              {recordCard(r)}
            </TimelineItem>
          ))
        )}
        <TimelineItem marker="past" last>
          <Collapsible title={t("Archives")} count={shownArchived.length}>
            {shownArchived.length === 0 ? (
              <AppText variant="small">{t("Aucun justificatif archivé.")}</AppText>
            ) : (
              shownArchived.map((r) => <View key={r.id}>{recordCard(r)}</View>)
            )}
          </Collapsible>
        </TimelineItem>
      </View>

      {material.notes ? (
        <Collapsible title={t("Informations")}>
          <Details rows={[[t("Notes"), material.notes]]} />
        </Collapsible>
      ) : null}

      <View style={styles.actions}>
        <Button
          label={material.archived_at ? t("Restaurer") : t("Archiver")}
          variant="secondary"
          icon={material.archived_at ? ArchiveRestore : Archive}
          onPress={() => write((r) => r.setArchived("materials", id, !material.archived_at))}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  shrink: { flexShrink: 1 },
  state: { fontSize: 18, fontWeight: "600" },
  actions: { gap: spacing.sm },
});
