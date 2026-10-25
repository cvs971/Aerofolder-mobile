import { Stack } from "expo-router";

import { colors, fonts } from "@/theme";

/**
 * Pile de navigation d'un onglet. Les écrans dessinent eux-mêmes le bandeau marine du site web
 * (voir Screen) ; seuls les formulaires affichent l'en-tête natif, aux couleurs AeroFolder,
 * avec « Enregistrer ».
 */
export function TabStack() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        headerStyle: { backgroundColor: colors.navy950 },
        headerTitleStyle: { fontFamily: fonts.semibold, color: colors.white },
        headerTintColor: colors.white,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.mist100 },
      }}
    />
  );
}
