import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Link } from "expo-router";
import { Bell } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useData } from "@/lib/db";
import { useT } from "@/lib/i18n/locale";
import { useProfile } from "@/lib/profile";
import { colors, fonts, sky } from "@/theme";

/**
 * Bandeau marine de l'app, repris du site web : fond « ciel » (dégradé marine et halo orange),
 * logo blanc, cloche des alertes et pastille orange aux initiales (Mon compte), filet orange en bas.
 */
export function AppHeader() {
  const insets = useSafeAreaInsets();
  const t = useT();
  const profile = useProfile();
  const alerts = useData((r) => r.attention().length);
  const initials = `${profile.first_name.charAt(0)}${profile.last_name.charAt(0)}`.toUpperCase() || "AF";

  return (
    <View>
      <LinearGradient colors={sky.colors} start={sky.start} end={sky.end} style={[styles.bar, { paddingTop: insets.top }]}>
        <LinearGradient colors={["rgba(255,122,18,0.22)", "rgba(255,122,18,0)"]} start={{ x: 1, y: 0 }} end={{ x: 0.4, y: 0.9 }} style={StyleSheet.absoluteFill} />
        <View style={styles.row}>
          <Link href="/" asChild>
            <Pressable accessibilityRole="link" accessibilityLabel={t("AeroFolder, accueil")} hitSlop={6}>
              <Image source={require("@/assets/images/logo-blanc.png")} style={styles.logo} contentFit="contain" />
            </Pressable>
          </Link>
          <View style={styles.actions}>
            <Link href="/alertes" asChild>
              <Pressable accessibilityRole="button" accessibilityLabel={t("Alertes")} style={styles.bell}>
                <Bell size={20} color={colors.white} />
                {alerts > 0 ? <View style={styles.bellDot} /> : null}
              </Pressable>
            </Link>
            <Link href="/compte" asChild>
              <Pressable accessibilityRole="button" accessibilityLabel={t("Mon compte")}>
                <LinearGradient colors={["#ff9a45", "#e8620c"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.avatar}>
                  <Text style={styles.initials}>{initials}</Text>
                </LinearGradient>
              </Pressable>
            </Link>
          </View>
        </View>
      </LinearGradient>
      <LinearGradient colors={["rgba(255,122,18,0)", "rgba(255,122,18,0.6)", "rgba(255,122,18,0)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.rule} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { overflow: "hidden" },
  row: { height: 64, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 },
  logo: { height: 30, aspectRatio: 1964 / 348 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  bell: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.15)" },
  bellDot: { position: "absolute", top: 8, right: 9, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.orange500, borderWidth: 1, borderColor: colors.navy950 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "rgba(255,255,255,0.25)" },
  initials: { color: colors.white, fontFamily: fonts.bold, fontSize: 14 },
  rule: { height: 1 },
});
