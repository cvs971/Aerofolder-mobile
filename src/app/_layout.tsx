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
import { useEffect } from "react";

import { AlertsSync } from "@/lib/alerts";
import { CloudSync, purgeTemporaryFiles } from "@/lib/cloud";
import { LocaleProvider } from "@/lib/i18n/locale";
import { colors } from "@/theme";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({ Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold });
  const ready = loaded || error !== null;

  useEffect(() => purgeTemporaryFiles(), []);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <LocaleProvider>
      <StatusBar style="light" />
      <AlertsSync />
      <CloudSync />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.mist100 } }}>
        <Stack.Screen name="ajouter" options={{ presentation: "formSheet", sheetAllowedDetents: [0.6, 0.9], sheetGrabberVisible: true }} />
      </Stack>
    </LocaleProvider>
  );
}
