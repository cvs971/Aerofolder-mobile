import {
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
  useFonts,
} from "@expo-google-fonts/figtree";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { AppLock } from "@/components/app-lock";
import { WebDialogs } from "@/components/web-dialogs";
import { AlertsSync } from "@/lib/alerts";
import { CloudSync, purgeTemporaryFiles, renewCloudAtStartup } from "@/lib/cloud";
import { prepareDb } from "@/lib/db";
import { LocaleProvider } from "@/lib/i18n/locale";
import { colors, fonts } from "@/theme";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({ Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold });
  // Base du dossier : immédiate sur le téléphone ; dans le navigateur, chargée depuis le stockage de la page.
  const [db, setDb] = useState<"loading" | "ready" | "failed">("loading");
  useEffect(() => {
    // Web : jeton Google expiré, la page part le renouveler ; rien ne s'affiche avant son retour.
    if (renewCloudAtStartup()) return;
    prepareDb().then(
      () => setDb("ready"),
      () => setDb("failed"),
    );
  }, []);
  const ready = (loaded || error !== null) && db !== "loading";

  useEffect(() => purgeTemporaryFiles(), []);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  if (db === "failed") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, backgroundColor: colors.mist100 }}>
        <Text style={{ fontFamily: fonts.medium, fontSize: 16, textAlign: "center", color: colors.ink }}>
          AeroFolder ne peut pas enregistrer de données dans ce navigateur. Quittez la navigation privée, puis rouvrez la page.
        </Text>
      </View>
    );
  }

  return (
    <LocaleProvider>
      <StatusBar style="light" />
      <WebDialogs />
      <AppLock />
      <AlertsSync />
      <CloudSync />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.mist100 } }}>
        <Stack.Screen name="ajouter" options={{ presentation: "formSheet", sheetAllowedDetents: [0.6, 0.9], sheetGrabberVisible: true }} />
      </Stack>
    </LocaleProvider>
  );
}
