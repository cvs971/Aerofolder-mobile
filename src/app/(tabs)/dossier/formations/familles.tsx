import { Plus } from "lucide-react-native";
import { StyleSheet, Switch, View } from "react-native";

import { Badge, Button, ListItem } from "@/components/dossier";
import { AppText, Card, Screen, SectionTitle } from "@/components/ui";
import { useData, write } from "@/lib/db";
import { describeMonths, effectiveFamilies, REFERENCE_VERIFIED_ON, RULE_SOURCE_LABEL } from "@/lib/dossier/families";
import { useFormat, useT } from "@/lib/i18n/locale";
import { colors, spacing } from "@/theme";

export default function FamiliesScreen() {
  const t = useT();
  const fmt = useFormat();
  const families = useData((r) => effectiveFamilies(r.familyPrefs(), r.customFamilies()));
  const reference = families.filter((f) => f.reference);
  const custom = families.filter((f) => !f.reference);

  const row = (f: (typeof families)[number], last: boolean) => (
    <View key={f.id} style={[styles.row, !last && styles.divider]}>
      <View style={styles.flex}>
        <ListItem
          href={{ pathname: "/dossier/formations/famille/[id]", params: { id: f.id } }}
          title={t(f.name)}
          subtitle={`${describeMonths(f.recurrenceMonths, t)} · ${t(RULE_SOURCE_LABEL[f.source])}`}
          badge={f.visible ? undefined : <Badge label={t("Masquée")} tone="idle" />}
          last
        />
      </View>
      <Switch
        value={f.visible}
        onValueChange={(visible) => write((r) => r.setFamilyPref(f.id, { visible }))}
        trackColor={{ true: colors.action }}
        accessibilityLabel={t("Afficher {name} dans les choix", { name: t(f.name) })}
      />
    </View>
  );

  return (
    <Screen title={t("Familles de formation")} back={t("Formations")}>
      <AppText variant="muted">
        {t("Une liste de choix, jamais une liste obligatoire. Masquez les familles qui ne vous concernent pas : vos certificats restent conservés.")}
      </AppText>
      <SectionTitle>{t("Proposées par AeroFolder")}</SectionTitle>
      <Card>{reference.map((f, i) => row(f, i === reference.length - 1))}</Card>
      <AppText variant="small">
        {t("Périodicités relevées le {date} dans les textes EASA (AMC Part-145, AMC 20-22). L'organisme et l'autorité décident de leur application.", {
          date: fmt.date(REFERENCE_VERIFIED_ON) ?? REFERENCE_VERIFIED_ON,
        })}
      </AppText>
      <SectionTitle>{t("Mes familles")}</SectionTitle>
      {custom.length > 0 ? <Card>{custom.map((f, i) => row(f, i === custom.length - 1))}</Card> : <AppText variant="muted">{t("Aucune famille personnelle.")}</AppText>}
      <Button label={t("Créer une famille")} variant="secondary" icon={Plus} href="/dossier/formations/famille/reglages" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.mist200 },
});
