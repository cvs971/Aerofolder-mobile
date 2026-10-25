import { Search, X } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";

import { colors, fonts, radius, spacing } from "@/theme";

import { AppText } from "./ui";

/** Champ de recherche des maquettes : fond gris clair arrondi, loupe à gauche. */
export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <View style={styles.search}>
      <Search size={18} color={colors.inkMuted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.inkMuted}
        accessibilityLabel={placeholder}
        returnKeyType="search"
        autoCorrect={false}
        style={styles.input}
      />
      {value ? (
        <Pressable onPress={() => onChange("")} accessibilityRole="button" hitSlop={8}>
          <X size={16} color={colors.inkMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Onglets de filtre des maquettes (« Tous · B1 · B2 ») : onglet actif en gras, souligné d'orange. */
export function FilterTabs<K extends string>({ options, value, onChange }: { options: { value: K; label: string }[]; value: K; onChange: (v: K) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: active }} style={styles.tab}>
            <AppText style={[styles.tabText, active && styles.tabTextActive]}>{o.label}</AppText>
            <View style={[styles.underline, active && styles.underlineActive]} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.control,
    backgroundColor: colors.mist200,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.ink, paddingVertical: 10 },
  tabs: { gap: spacing.xl, paddingHorizontal: spacing.xs },
  tab: { alignItems: "center", gap: 6 },
  tabText: { fontFamily: fonts.medium, fontSize: 16, color: colors.inkMuted },
  tabTextActive: { fontFamily: fonts.bold, color: colors.navy950 },
  underline: { height: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: "transparent" },
  underlineActive: { backgroundColor: colors.orange500 },
});

const PILL: Record<string, { fg: string; bg: string }> = {
  B1: { fg: colors.watch700, bg: colors.watch100 },
  B2: { fg: "#b84d08", bg: colors.orange50 },
  C: { fg: colors.ok700, bg: colors.ok100 },
};

/** Catégories d'expérience en pastilles séparées, comme les maquettes : B1 en bleu, B2 en orange. */
export function CategoryPills({ categories }: { categories: readonly string[] }) {
  const shown = ["B1", "B2", "C"].filter((c) => categories.includes(c));
  return (
    <View style={pills.row}>
      {shown.map((c) => (
        <View key={c} style={[pills.pill, { backgroundColor: PILL[c]!.bg }]}>
          <AppText style={[pills.text, { color: PILL[c]!.fg }]}>{c}</AppText>
        </View>
      ))}
    </View>
  );
}

const pills = StyleSheet.create({
  row: { flexDirection: "row", gap: 6 },
  pill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  text: { fontFamily: fonts.bold, fontSize: 13 },
});
