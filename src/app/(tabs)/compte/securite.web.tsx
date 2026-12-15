import { KeyRound, LockKeyhole, Unlock } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Alert, StyleSheet, TextInput } from "react-native";

import { Button, confirmDestructive } from "@/components/dossier";
import { FormSection, Notice, SwitchField } from "@/components/form";
import { AppText, Card, Screen } from "@/components/ui";
import { useT } from "@/lib/i18n/locale";
import { biometricName, checkPin, disableFaceId, disableLock, enableFaceId, faceIdAvailable, PIN_LENGTH, setPin, useLockInfo, validPin } from "@/lib/lock.web";
import { colors, fonts, radius, spacing } from "@/theme";

/** Version web : verrouillage d'AeroFolder par un code, et par Face ID (Windows Hello sur PC). */
export default function SecurityScreen() {
  const t = useT();
  const info = useLockInfo();
  const bio = biometricName();
  const [canFaceId, setCanFaceId] = useState(false);
  const [editing, setEditing] = useState(false);
  const [pin1, setPin1] = useState("");
  const [pin2, setPin2] = useState("");
  const [current, setCurrent] = useState("");

  useEffect(() => {
    void faceIdAvailable().then(setCanFaceId);
  }, []);

  const digits = (v: string) => v.replace(/\D/g, "").slice(0, PIN_LENGTH.max);

  async function savePin() {
    if (!validPin(pin1)) return Alert.alert(t("Le code doit compter de 4 à 8 chiffres."));
    if (pin1 !== pin2) return Alert.alert(t("Les deux codes ne sont pas identiques."));
    if (info.enabled && !(await checkPin(current))) return Alert.alert(t("Code actuel incorrect."));
    const first = !info.enabled;
    await setPin(pin1);
    setPin1("");
    setPin2("");
    setCurrent("");
    setEditing(false);
    if (first && canFaceId) {
      Alert.alert(t("Verrouillage activé"), t("Voulez-vous aussi déverrouiller AeroFolder avec {name} ?", { name: bio }), [
        { text: t("Plus tard"), style: "cancel" },
        { text: t("Activer {name}", { name: bio }), onPress: () => void turnOnFaceId() },
      ]);
    } else {
      Alert.alert(first ? t("Verrouillage activé") : t("Code modifié"));
    }
  }

  async function turnOnFaceId() {
    try {
      if (!(await enableFaceId())) Alert.alert(t("{name} n'a pas pu être activé.", { name: bio }));
    } catch {
      Alert.alert(t("{name} n'a pas pu être activé.", { name: bio }));
    }
  }

  function turnOff() {
    if (!(current && validPin(current))) return Alert.alert(t("Tapez votre code actuel pour désactiver le verrouillage."));
    void checkPin(current).then((ok) => {
      if (!ok) return Alert.alert(t("Code actuel incorrect."));
      confirmDestructive({
        title: t("Désactiver le verrouillage ?"),
        message: t("AeroFolder s'ouvrira sans code ni {name}.", { name: bio }),
        confirm: t("Désactiver"),
        cancel: t("Annuler"),
        onConfirm: () => {
          disableLock();
          setCurrent("");
        },
      });
    });
  }

  const pinInput = (value: string, onChange: (v: string) => void, label: string) => (
    <TextInput
      value={value}
      onChangeText={(v) => onChange(digits(v))}
      secureTextEntry
      keyboardType="number-pad"
      inputMode="numeric"
      autoComplete="off"
      placeholder={label}
      placeholderTextColor={colors.inkMuted}
      accessibilityLabel={label}
      style={styles.input}
    />
  );

  return (
    <Screen title={t("Code et {name}", { name: bio })} back={t("Mon compte")}>
      <AppText variant="muted">
        {t("Demandez un code ou {name} à chaque ouverture d'AeroFolder, et après une minute hors de l'app. Personne ne peut alors consulter votre dossier sur cet appareil sans vous.", { name: bio })}
      </AppText>

      {!info.enabled || editing ? (
        <FormSection title={info.enabled ? t("Changer le code") : t("Choisir un code")}>
          {info.enabled ? pinInput(current, setCurrent, t("Code actuel")) : null}
          {pinInput(pin1, setPin1, t("Nouveau code (4 à 8 chiffres)"))}
          {pinInput(pin2, setPin2, t("Confirmer le code"))}
          <Button label={info.enabled ? t("Enregistrer le code") : t("Activer le verrouillage")} icon={LockKeyhole} onPress={() => void savePin()} />
          {info.enabled ? <Button label={t("Annuler")} variant="secondary" onPress={() => setEditing(false)} /> : null}
        </FormSection>
      ) : (
        <>
          <Card style={styles.card}>
            <AppText variant="label">{t("Verrouillage activé")}</AppText>
            {canFaceId ? (
              <SwitchField
                label={t("Déverrouiller avec {name}", { name: bio })}
                value={info.faceId}
                onChange={(on) => (on ? void turnOnFaceId() : disableFaceId())}
                hint={t("L'appareil vérifie votre visage ou votre empreinte ; AeroFolder ne reçoit jamais votre image.")}
              />
            ) : (
              <AppText variant="small">{t("{name} n'est pas disponible ici : le code reste demandé.", { name: bio })}</AppText>
            )}
            <Button label={t("Changer le code")} variant="secondary" icon={KeyRound} onPress={() => setEditing(true)} />
          </Card>
          <FormSection title={t("Désactiver le verrouillage")}>
            {pinInput(current, setCurrent, t("Code actuel"))}
            <Button label={t("Désactiver le verrouillage")} variant="secondary" icon={Unlock} onPress={turnOff} />
          </FormSection>
        </>
      )}

      <Notice tone="warn">
        {t("Code oublié ? L'écran de verrouillage permet d'effacer AeroFolder de cet appareil ; reconnectez-vous ensuite à votre cloud pour retrouver votre dossier synchronisé.")}
      </Notice>
      <AppText variant="small" style={styles.center}>
        {t("Le code n'est jamais enregistré en clair sur le téléphone.")}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  center: { textAlign: "center" },
  input: {
    fontFamily: fonts.medium,
    fontSize: 18,
    letterSpacing: 4,
    color: colors.ink,
    backgroundColor: colors.mist50,
    borderWidth: 1,
    borderColor: colors.mist300,
    borderRadius: radius.control,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
});
