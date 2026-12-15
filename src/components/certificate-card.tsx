import { router, type Href } from "expo-router";
import { Archive, ArchiveRestore, Pencil, Trash2 } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { write } from "@/lib/db";
import type { Certificate } from "@/lib/dossier/model";
import { certificateGroup, daysUntil, expiryStatus } from "@/lib/dossier/status";
import { removeRecord } from "@/lib/files/store";
import { useFormat, useT } from "@/lib/i18n/locale";
import { mark } from "@/lib/i18n/translate";
import { colors, spacing } from "@/theme";

import { Badge, Button, cellState, confirmDestructive, Details } from "./dossier";
import { FilesSection } from "./files-section";
import { CurrentPill, ExpandableCard, ExpiryRow, MetaLine } from "./suivi";
import { AppText } from "./ui";
import { cloudDeleteNote } from "@/lib/cloud";

/** Motif d'archivage affiché à la place d'un statut d'échéance (règle web). */
export function archiveLabel(c: Pick<Certificate, "archived_at" | "archive_reason" | "expires_on">): string {
  if (c.archive_reason === "replaced") return mark("Remplacé");
  if (c.archived_at) return mark("Archivé");
  if (c.expires_on && daysUntil(c.expires_on) < 0) return mark("Expiré");
  return mark("Archivé");
}

/**
 * Carte d'un certificat dans une frise : résumé (intitulé, « Actuel », date, organisme, statut),
 * puis détails, fichiers et actions à déplier. Une formation initiale ne s'archive jamais.
 */
export function CertificateCard({ c, editHref, linkedNames, hasFile }: { c: Certificate; editHref: Href; linkedNames?: string[]; hasFile: boolean }) {
  const t = useT();
  const fmt = useFormat();
  const group = certificateGroup(c);
  const isCurrent = group === "current";
  const inArchive = group === "archive";
  const status = expiryStatus(c.expires_on);

  function remove() {
    confirmDestructive({
      title: t("Supprimer ce certificat ?"),
      message: t("Le certificat et ses fichiers seront effacés de ce téléphone. Cette action est définitive.") + cloudDeleteNote(t),
      confirm: t("Supprimer"),
      cancel: t("Annuler"),
      onConfirm: () => removeRecord("certificate", c.id),
    });
  }

  return (
    <ExpandableCard
      highlight={isCurrent}
      state={isCurrent || (group === "initial" && c.expires_on) ? cellState(status) : null}
      label={t("Détails et fichiers")}
      summary={
        <>
          <View style={styles.titleRow}>
            <AppText variant="label" style={styles.title}>
              {c.title}
            </AppText>
            {isCurrent ? <CurrentPill /> : null}
            {inArchive ? <Badge label={t(archiveLabel(c))} tone="idle" /> : null}
          </View>
          <MetaLine parts={[fmt.date(c.trained_on), c.provider, c.level_label && t(c.level_label)]} hasFile={hasFile} />
          {!inArchive ? <ExpiryRow status={status} expiresOn={c.expires_on} missingFile={!hasFile} /> : null}
          {linkedNames && linkedNames.length > 0 ? (
            <AppText variant="small" style={styles.linked}>
              {t("Aussi rattaché à :")} {linkedNames.join(", ")}
            </AppText>
          ) : null}
        </>
      }>
      <Details
        rows={[
          [t("Organisme"), c.provider],
          [t("Date de formation"), fmt.date(c.trained_on)],
          [t("Échéance"), fmt.date(c.expires_on) ?? t("Aucune échéance renseignée")],
          [t("Niveau ou phase"), c.level_label ? t(c.level_label) : null],
          [t("Numéro du certificat"), c.certificate_number],
          [t("Notes"), c.notes],
        ]}
      />
      <FilesSection parentType="certificate" parentId={c.id} />
      <View style={styles.actions}>
        <Button label={t("Modifier")} variant="secondary" icon={Pencil} onPress={() => router.push(editHref)} />
        {isCurrent ? <Button label={t("Archiver")} variant="secondary" icon={Archive} onPress={() => write((r) => r.setArchived("certificates", c.id, true))} /> : null}
        {inArchive && c.archived_at ? (
          <Button label={t("Restaurer")} variant="secondary" icon={ArchiveRestore} onPress={() => write((r) => r.setArchived("certificates", c.id, false))} />
        ) : null}
        <Button label={t("Supprimer")} variant="danger" icon={Trash2} onPress={remove} />
      </View>
    </ExpandableCard>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  title: { flexShrink: 1 },
  linked: { color: colors.navy800, fontWeight: "600" },
  actions: { gap: spacing.sm },
});
