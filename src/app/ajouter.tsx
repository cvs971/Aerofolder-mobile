import { router, type Href } from "expo-router";
import { BadgeCheck, FileText, GraduationCap, IdCard, Plane, ShieldCheck, Wrench, X, type LucideIcon } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { AppText, RubricIcon } from "@/components/ui";
import { useData } from "@/lib/db";
import { useT } from "@/lib/i18n/locale";
import { mark } from "@/lib/i18n/translate";
import { colors, radius, spacing, type Rubric } from "@/theme";

type Action = { label: string; href: Href; icon: LucideIcon; rubric: Rubric };

const ACTIONS: Action[] = [
  { label: mark("Licence Part-66"), href: "/dossier/licences/form", icon: IdCard, rubric: "licence" },
  { label: mark("Carte APRS"), href: "/dossier/aprs/form", icon: BadgeCheck, rubric: "aprs" },
  { label: mark("Qualification"), href: "/dossier/qualifications/form", icon: ShieldCheck, rubric: "qualification" },
  { label: mark("Formation"), href: "/dossier/formations/form", icon: GraduationCap, rubric: "formation" },
  { label: mark("Justificatif d'expérience"), href: "/dossier/experience/justificatif", icon: Wrench, rubric: "experience" },
  { label: mark("Matériel"), href: "/dossier/experience/materiel/form", icon: Plane, rubric: "experience" },
  { label: mark("Autre document"), href: "/dossier/autres/form", icon: FileText, rubric: "autre" },
];

/** Feuille du bouton « + » (comme sur le site web) : que voulez-vous ajouter ? */
export default function AddSheet() {
  const t = useT();
  const hasMaterial = useData((r) => r.list("materials", { archived: false }).length > 0);
  const actions = ACTIONS.filter((a) => a.label !== "Justificatif d'expérience" || hasMaterial);

  function open(href: Href) {
    router.dismiss();
    router.push(href);
  }

  return (
    <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
      <View style={styles.head}>
        <AppText style={styles.title}>{t("Que voulez-vous ajouter ?")}</AppText>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={t("Fermer")} hitSlop={10} style={styles.close}>
          <X size={20} color={colors.ink} />
        </Pressable>
      </View>
      <View style={styles.grid}>
        {actions.map((a) => (
          <Pressable key={a.label} onPress={() => open(a.href)} accessibilityRole="button" style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
            <RubricIcon icon={a.icon} rubric={a.rubric} />
            <AppText variant="label" style={styles.tileText}>
              {t(a.label)}
            </AppText>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.white },
  content: { padding: spacing.xl, gap: spacing.lg },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 19, fontWeight: "800", color: colors.navy950 },
  close: { padding: 6, borderRadius: radius.pill },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  tile: {
    width: "47%",
    minHeight: 112,
    justifyContent: "space-between",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.mist200,
  },
  tileText: { color: colors.navy950, fontWeight: "700" },
  pressed: { backgroundColor: colors.mist50, borderColor: colors.navy500 },
});
