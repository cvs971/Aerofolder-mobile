import { router, useNavigationContainerRef } from "expo-router";
import Tabs, { type BottomTabBarProps } from "expo-router/js-tabs";
import { Bell, FolderOpen, House, Plus, UserRound, type LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useT } from "@/lib/i18n/locale";
import { mark } from "@/lib/i18n/translate";
import { colors, fonts } from "@/theme";

/** Onglets visibles, dans l'ordre des maquettes : Accueil, Dossier, « + », Alertes, Compte. */
const TABS: { name: string; label: string; icon: LucideIcon }[] = [
  { name: "(accueil)", label: mark("Accueil"), icon: House },
  { name: "dossier", label: mark("Dossier"), icon: FolderOpen },
  { name: "alertes", label: mark("Alertes"), icon: Bell },
  { name: "compte", label: mark("Compte"), icon: UserRound },
];

type NavState = { key?: string; index?: number; routes?: { key?: string; state?: NavState }[] };

/** Pile de navigation imbriquée sous la route `routeKey`, cherchée dans tout l'arbre de navigation. */
function stackOf(state: NavState | undefined, routeKey: string): NavState | undefined {
  for (const r of state?.routes ?? []) {
    if (r.key === routeKey) return r.state;
    const found = stackOf(r.state, routeKey);
    if (found) return found;
  }
  return undefined;
}

/** Barre du bas des maquettes : onglet actif en marine souligné d'orange, bouton « + » orange au centre. */
function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const root = useNavigationContainerRef();
  const current = state.routes[state.index]?.name;

  const tab = ({ name, label, icon: Icon }: (typeof TABS)[number]) => {
    const active = current === name;
    return (
      <Pressable
        key={name}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        onPress={() => {
          const route = state.routes.find((r) => r.name === name);
          if (!route) return;
          const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (event.defaultPrevented) return;
          // Un onglet s'ouvre toujours sur sa page d'accueil (Dossier → les rubriques), pas sur le dernier écran consulté.
          const nested = stackOf(root.isReady() ? root.getRootState() : undefined, route.key);
          if (nested?.key && (nested.index ?? 0) > 0) root.dispatch({ type: "POP_TO_TOP", target: nested.key });
          if (!active) navigateToTab(route.key);
        }}
        style={styles.tab}>
        <Icon size={24} color={active ? colors.navy950 : colors.inkMuted} strokeWidth={active ? 2.3 : 1.8} fill={active && name !== "alertes" ? colors.navy950 : "none"} />
        <Text style={[styles.label, active && styles.labelActive]}>{t(label)}</Text>
        <View style={[styles.underline, active && styles.underlineActive]} />
      </Pressable>
    );
  };

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {TABS.slice(0, 2).map(tab)}
      <View style={styles.tab}>
        <Pressable onPress={() => router.push("/ajouter")} accessibilityRole="button" accessibilityLabel={t("Ajouter")} style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}>
          <Plus size={30} color={colors.white} strokeWidth={2.4} />
        </Pressable>
      </View>
      {TABS.slice(2).map(tab)}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="(accueil)" />
      <Tabs.Screen name="dossier" />
      <Tabs.Screen name="alertes" />
      <Tabs.Screen name="compte" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "flex-end",
    backgroundColor: colors.white,
    paddingTop: 8,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    boxShadow: "0 -6px 20px -10px rgba(1, 28, 67, 0.25)",
  },
  tab: { flex: 1, alignItems: "center", gap: 3 },
  label: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkMuted },
  labelActive: { fontFamily: fonts.bold, color: colors.navy950 },
  underline: { height: 3, width: 36, borderRadius: 2, backgroundColor: "transparent" },
  underlineActive: { backgroundColor: colors.orange500 },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    marginTop: -26,
    marginBottom: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.orange500,
    boxShadow: "0 8px 18px -6px rgba(232, 98, 12, 0.6)",
  },
  fabPressed: { transform: [{ scale: 0.96 }] },
});
