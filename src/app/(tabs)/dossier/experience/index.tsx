import { Plane, Plus } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Badge, Button, EmptyState, ListItem } from "@/components/dossier";
import { ItemFiles } from "@/components/files-section";
import { CategoryPills, FilterTabs, SearchField } from "@/components/filters";
import { AppText, Card, Screen, SectionTitle } from "@/components/ui";
import { useData } from "@/lib/db";
import { CATEGORY_CHOICES, type CategoryFilter } from "@/lib/dossier/categories";
import { filterMaterials } from "@/lib/dossier/experience-filter";
import { MATERIAL_GROUP_LABELS, MATERIAL_KINDS, type MaterialKind } from "@/lib/dossier/constants";
import { useFormat, useT } from "@/lib/i18n/locale";
import { spacing } from "@/theme";

/**
 * Expérience, comme la version web : les matériels d'abord, par type. On ouvre un aéronef, un moteur
 * ou un équipement pour consulter ses justificatifs.
 */
export default function ExperienceScreen() {
  const t = useT();
  const fmt = useFormat();
  const [showArchived, setShowArchived] = useState(false);
  const materials = useData((r) => r.list("materials", { archived: showArchived }));
  const records = useData((r) => r.list("experience_records", { archived: false }));
  const files = useData((r) => r.fileCounts());
  const hasActive = useData((r) => r.list("materials", { archived: false }).length > 0);
  const archivedCount = useData((r) => r.list("materials", { archived: true }).length);

  const [q, setQ] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("");
  const filtering = Boolean(q || category);
  const shown = filterMaterials(materials, records, { q, kind: "", category, year: "" });
  const groups = (Object.keys(MATERIAL_KINDS) as MaterialKind[]).map((kind) => ({ kind, items: shown.filter((m) => m.kind === kind) })).filter((g) => g.items.length > 0);
  const tabs: { value: CategoryFilter; label: string }[] = [{ value: "", label: t("Tous") }, ...CATEGORY_CHOICES.map((c) => ({ value: c.value as CategoryFilter, label: c.label }))];

  return (
    <Screen
      title={t("Expérience")}
      subtitle={t("Vos matériels d'abord : ouvrez un aéronef, un moteur ou un équipement pour consulter ses justificatifs.")}
      back={t("Mon dossier")}
      action={showArchived ? null : { label: t("Ajouter un matériel"), href: "/dossier/experience/materiel/form" }}>
      {materials.length > 0 || filtering ? (
        <>
          <SearchField value={q} onChange={setQ} placeholder={t("Rechercher un avion, moteur ou équipement")} />
          <FilterTabs options={tabs} value={category} onChange={setCategory} />
        </>
      ) : null}

      {materials.length > 0 && groups.length === 0 ? (
        <Card>
          <AppText variant="muted">{t("Aucun matériel ne correspond à ces critères.")}</AppText>
        </Card>
      ) : null}
      {materials.length === 0 ? (
        <EmptyState
          icon={Plane}
          title={showArchived ? t("Aucun matériel archivé") : t("Aucun matériel enregistré")}
          text={
            showArchived
              ? t("Les matériels archivés restent conservés et apparaissent ici.")
              : t("Commencez par ajouter un aéronef, un moteur, une hélice, un APU ou un équipement, puis associez-lui vos justificatifs. Aucune saisie détaillée de chaque tâche n'est demandée.")
          }
        />
      ) : (
        groups.map(({ kind, items }) => (
          <View key={kind} style={styles.group}>
            <SectionTitle>{t(MATERIAL_GROUP_LABELS[kind])}</SectionTitle>
            <Card>
              {items.map((m, i) => {
                const mine = records.filter((r) => r.material_id === m.id);
                const cats = [...new Set(mine.flatMap((r) => r.categories))].sort();
                const missing = mine.filter((r) => !files.has(r.id)).length;
                return (
                  <ListItem
                    key={m.id}
                    href={{ pathname: "/dossier/experience/materiel/[id]", params: { id: m.id } }}
                    title={[m.designation, m.variant].filter(Boolean).join(" · ")}
                    subtitle={[m.kind === "other" ? m.kind_label : null, m.manufacturer, fmt.plural(mine.length, "justificatif", "justificatifs")].filter(Boolean).join(" · ")}
                    badge={
                      <View style={styles.badges}>
                        {cats.length > 0 ? <CategoryPills categories={cats} /> : <Badge label={t("Aucun justificatif")} tone="idle" />}
                        {missing > 0 ? <Badge label={fmt.plural(missing, "fichier manquant", "fichiers manquants")} tone="idle" /> : null}
                      </View>
                    }
                    footer={<ItemFiles parentType="experience" parentIds={mine.map((r) => r.id)} />}
                    last={i === items.length - 1}
                  />
                );
              })}
            </Card>
          </View>
        ))
      )}

      {hasActive && !showArchived ? <Button label={t("Ajouter un justificatif")} variant="secondary" icon={Plus} href="/dossier/experience/justificatif" /> : null}
      <Button variant="secondary" label={showArchived ? t("Revenir aux matériels actifs") : t("Voir les archives ({n})", { n: archivedCount })} onPress={() => setShowArchived((s) => !s)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
});
