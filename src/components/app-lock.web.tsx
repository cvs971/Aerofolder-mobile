import { Image } from "expo-image";
import { ScanFace } from "lucide-react-native";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { useT } from "@/lib/i18n/locale";
import { biometricName, eraseThisDevice, PIN_LENGTH, unlockWithFaceId, unlockWithPin, useLocked, useLockInfo, waitSeconds } from "@/lib/lock.web";
import { colors, fonts, radius, spacing } from "@/theme";

import { AppText } from "./ui";

/** Version web : écran de verrouillage, par-dessus toute l'app, tant que le code ou Face ID n'a pas été validé. */
export function AppLock() {
  const t = useT();
  const locked = useLocked();
  const { faceId } = useLockInfo();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [forgot, setForgot] = useState(false);

  // Tant que c'est verrouillé, le reste de l'app est inerte : ni clic, ni clavier, ni lecteur d'écran.
  useEffect(() => {
    const root = document.getElementById("root");
    if (!root || !locked) return;
    root.inert = true;
    root.setAttribute("aria-hidden", "true");
    return () => {
      root.inert = false;
      root.removeAttribute("aria-hidden");
    };
  }, [locked]);

  if (!locked) return null;

  async function tryPin(value: string) {
    if (value.length < PIN_LENGTH.min || checking) return;
    setChecking(true);
    const ok = await unlockWithPin(value);
    setChecking(false);
    setPin(""); // le code tapé ne reste jamais affiché, même masqué
    if (!ok) {
      const wait = waitSeconds();
      setError(wait > 0 ? t("Trop d'essais. Réessayez dans {n} secondes.", { n: wait }) : t("Code incorrect."));
    }
  }

  async function tryFaceId() {
    setError(null);
    const result = await unlockWithFaceId();
    if (result !== true) setError(t("{name} n'a pas fonctionné ({reason}). Tapez votre code.", { name: biometricName(), reason: result }));
  }

  return createPortal(
    <View style={styles.screen} accessibilityViewIsModal>
      <Image source={require("@/assets/images/logo-blanc.png")} style={styles.logo} contentFit="contain" accessibilityLabel="AeroFolder" />
      <AppText variant="label" style={styles.title}>
        {t("AeroFolder est verrouillé")}
      </AppText>
      {faceId ? (
        <Pressable onPress={() => void tryFaceId()} accessibilityRole="button" style={({ pressed }) => [styles.faceId, pressed && styles.pressed]}>
          <ScanFace size={26} color={colors.navy950} />
          <AppText variant="label" style={styles.faceIdText}>
            {t("Déverrouiller avec {name}", { name: biometricName() })}
          </AppText>
        </Pressable>
      ) : null}
      <AppText style={styles.hint}>{faceId ? t("ou tapez votre code") : t("Tapez votre code")}</AppText>
      <TextInput
        value={pin}
        onChangeText={(v) => {
          const digits = v.replace(/\D/g, "").slice(0, PIN_LENGTH.max);
          setPin(digits);
          setError(null);
        }}
        onSubmitEditing={() => void tryPin(pin)}
        secureTextEntry
        keyboardType="number-pad"
        inputMode="numeric"
        autoComplete="off"
        textContentType="oneTimeCode"
        autoFocus={!faceId}
        accessibilityLabel={t("Code")}
        style={styles.input}
      />
      <Pressable onPress={() => void tryPin(pin)} accessibilityRole="button" style={({ pressed }) => [styles.ok, pin.length < PIN_LENGTH.min && styles.disabled, pressed && styles.pressed]}>
        <AppText variant="label" style={styles.okText}>
          {t("Déverrouiller")}
        </AppText>
      </Pressable>
      {error ? <AppText style={styles.error}>{error}</AppText> : null}
      {forgot ? (
        <View style={styles.forgot}>
          <AppText style={styles.forgotText}>
            {t("Effacer AeroFolder de cet appareil ? Votre dossier synchronisé dans le cloud n'est pas touché : reconnectez-vous ensuite pour le retrouver. Ce qui n'a pas encore été synchronisé sera perdu.")}
          </AppText>
          <Pressable onPress={() => void eraseThisDevice()} accessibilityRole="button" style={({ pressed }) => [styles.erase, pressed && styles.pressed]}>
            <AppText variant="label" style={styles.okText}>
              {t("Effacer cet appareil")}
            </AppText>
          </Pressable>
          <Pressable onPress={() => setForgot(false)} accessibilityRole="button">
            <AppText style={styles.link}>{t("Annuler")}</AppText>
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={() => setForgot(true)} accessibilityRole="button">
          <AppText style={styles.link}>{t("Code oublié ?")}</AppText>
        </Pressable>
      )}
    </View>,
    document.body,
  );
}

const styles = StyleSheet.create({
  screen: {
    position: "fixed" as "absolute",
    inset: 0,
    zIndex: 2000,
    backgroundColor: colors.navy950,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    gap: spacing.lg,
  },
  logo: { width: 200, aspectRatio: 1964 / 348 },
  title: { color: colors.white, fontSize: 20, marginTop: spacing.md },
  faceId: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.orange500, borderRadius: radius.pill, paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  faceIdText: { color: colors.navy950 },
  hint: { color: colors.mist300 },
  input: {
    width: 220,
    textAlign: "center",
    fontSize: 28,
    letterSpacing: 8,
    fontFamily: fonts.bold,
    color: colors.white,
    borderBottomWidth: 2,
    borderBottomColor: colors.orange500,
    paddingVertical: spacing.sm,
  },
  ok: { borderRadius: radius.pill, borderWidth: 1, borderColor: colors.mist300, paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  okText: { color: colors.white },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
  error: { color: "#ffb4ab", textAlign: "center" },
  forgot: { maxWidth: 360, alignItems: "center", gap: spacing.md },
  forgotText: { color: colors.mist300, textAlign: "center" },
  erase: { borderRadius: radius.pill, backgroundColor: "#b3261e", paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  link: { color: colors.mist300, textDecorationLine: "underline" },
});
