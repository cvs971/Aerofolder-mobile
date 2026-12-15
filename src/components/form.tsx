import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Check, X } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View, type TextInputProps } from "react-native";

import { fromIso, toIso } from "@/lib/dossier/dates";
import { useFormat, useLocale, useT } from "@/lib/i18n/locale";
import { colors, fonts, radius, spacing } from "@/theme";

import { WebDateInput } from "./date-input";
import { Button } from "./dossier";
import { AppText, Card } from "./ui";

/**
 * Écran de formulaire : bouton « Enregistrer » dans l'en-tête (ou sous les champs avec `saveBelow`),
 * défilement au-dessus du clavier.
 * Le bouton est désactivé pendant l'enregistrement pour éviter un double envoi.
 */
export function FormScreen({
  title,
  onSave,
  saving,
  formError,
  saveBelow,
  children,
}: {
  title: string;
  onSave: () => void;
  saving?: boolean;
  formError?: string | null;
  saveBelow?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <>
      <StatusBar style="light" />
      <Stack.Screen
        options={{
          title,
          headerShown: true,
          headerRight: saveBelow ? undefined : () => (
            <Pressable onPress={onSave} disabled={saving} accessibilityRole="button" hitSlop={10} style={({ pressed }) => [styles.saveButton, (pressed || saving) && styles.dim]}>
              <AppText variant="label" style={styles.saveText}>
                {t("Enregistrer")}
              </AppText>
            </Pressable>
          ),
        }}
      />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          style={styles.screen}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic">
          {formError ? (
            <View style={styles.formError} accessibilityRole="alert">
              <AppText variant="label" style={styles.errorText}>
                {t(formError)}
              </AppText>
            </View>
          ) : null}
          {children}
          {saveBelow ? <Button label={t("Enregistrer")} onPress={saving ? undefined : onSave} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

export function FormSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? (
        <AppText variant="small" style={styles.sectionTitle}>
          {title}
        </AppText>
      ) : null}
      <Card style={styles.sectionCard}>{children}</Card>
    </View>
  );
}

export function Field({ label, required, hint, error, children }: { label: string; required?: boolean; hint?: string | null; error?: string; children: ReactNode }) {
  const t = useT();
  return (
    <View style={styles.field}>
      <AppText variant="label">
        {label}
        {required ? <AppText style={styles.required}> *</AppText> : null}
      </AppText>
      {children}
      {error ? (
        <AppText variant="small" style={styles.errorText} accessibilityRole="alert">
          {t(error)}
        </AppText>
      ) : hint ? (
        <AppText variant="small">{hint}</AppText>
      ) : null}
    </View>
  );
}

export function TextField({
  label,
  value,
  onChange,
  error,
  required,
  hint,
  multiline,
  ...props
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
  hint?: string | null;
  multiline?: boolean;
} & Omit<TextInputProps, "value" | "onChangeText" | "onChange">) {
  return (
    <Field label={label} required={required} hint={hint} error={error}>
      <TextInput
        {...props}
        value={value}
        onChangeText={onChange}
        multiline={multiline}
        accessibilityLabel={label}
        placeholderTextColor={colors.mist300}
        style={[styles.input, multiline && styles.multiline, error ? styles.inputError : null]}
      />
    </Field>
  );
}

/** Date facultative ou obligatoire, avec le sélecteur natif. Valeur « AAAA-MM-JJ » ou chaîne vide. */
export function DateField({
  label,
  value,
  onChange,
  error,
  required,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
  hint?: string | null;
}) {
  const t = useT();
  const fmt = useFormat();
  const { locale } = useLocale();
  const [open, setOpen] = useState(false);
  const current = value ? fromIso(value) : new Date();

  function show() {
    if (Platform.OS === "web") return; // le champ date du navigateur s'en charge
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({ value: current, mode: "date", onValueChange: (_, date) => onChange(toIso(date)) });
    } else {
      if (!value) onChange(toIso(current));
      setOpen((o) => !o);
    }
  }

  return (
    <Field label={label} required={required} hint={hint} error={error}>
      <View style={styles.dateRow}>
        <Pressable onPress={show} accessibilityRole="button" accessibilityLabel={label} style={[styles.input, styles.dateButton, error ? styles.inputError : null]}>
          <AppText style={value ? undefined : styles.placeholder}>{value ? fmt.date(value) : t("Choisir une date")}</AppText>
          {Platform.OS === "web" ? <WebDateInput value={value} onChange={onChange} label={label} required={required} /> : null}
        </Pressable>
        {value && !required ? (
          <Pressable
            onPress={() => {
              onChange("");
              setOpen(false);
            }}
            accessibilityRole="button"
            accessibilityLabel={t("Effacer la date")}
            hitSlop={8}
            style={styles.clear}>
            <X size={18} color={colors.inkMuted} />
          </Pressable>
        ) : null}
      </View>
      {open && Platform.OS === "ios" ? (
        <View>
          <DateTimePicker
            value={current}
            mode="date"
            display="inline"
            locale={locale === "fr" ? "fr-FR" : "en-GB"}
            accentColor={colors.action}
            themeVariant="light"
            onValueChange={(_, date) => onChange(toIso(date))}
          />
          <Pressable onPress={() => setOpen(false)} accessibilityRole="button" style={styles.doneButton}>
            <AppText variant="label" style={styles.saveText}>
              {t("Valider la date")}
            </AppText>
          </Pressable>
        </View>
      ) : null}
    </Field>
  );
}

type Option<K extends string> = { value: K; label: string };

/** Choix unique en pastilles. */
export function ChoiceField<K extends string>({
  label,
  options,
  value,
  onChange,
  error,
  required,
  hint,
}: {
  label: string;
  options: Option<K>[];
  value: K | "";
  onChange: (value: K) => void;
  error?: string;
  required?: boolean;
  hint?: string | null;
}) {
  return (
    <Field label={label} required={required} hint={hint} error={error}>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {options.map((o) => (
          <Chip key={o.value} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} role="radio" />
        ))}
      </View>
    </Field>
  );
}

/** Choix multiple en pastilles. */
export function MultiChoiceField<K extends string>({
  label,
  options,
  value,
  onChange,
  error,
  required,
  hint,
}: {
  label: string;
  options: Option<K>[];
  value: K[];
  onChange: (value: K[]) => void;
  error?: string;
  required?: boolean;
  hint?: string | null;
}) {
  const toggle = (k: K) => onChange(value.includes(k) ? value.filter((v) => v !== k) : [...value, k]);
  return (
    <Field label={label} required={required} hint={hint} error={error}>
      <View style={styles.chips}>
        {options.map((o) => (
          <Chip key={o.value} label={o.label} selected={value.includes(o.value)} onPress={() => toggle(o.value)} role="checkbox" />
        ))}
      </View>
    </Field>
  );
}

function Chip({ label, selected, onPress, role }: { label: string; selected: boolean; onPress: () => void; role: "radio" | "checkbox" }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={{ checked: selected }}
      style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.dim]}>
      {selected ? <Check size={14} color={colors.white} strokeWidth={3} /> : null}
      <AppText variant="label" style={[styles.chipText, selected && styles.chipTextSelected]}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function SwitchField({ label, hint, value, onChange }: { label: string; hint?: string | null; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.flex}>
        <AppText variant="label">{label}</AppText>
        {hint ? <AppText variant="small">{hint}</AppText> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.action }} accessibilityLabel={label} />
    </View>
  );
}

/** Encadré d'information (règle appliquée, avertissement). */
export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return (
    <View style={[styles.notice, tone === "warn" ? styles.noticeWarn : styles.noticeInfo]}>
      <AppText variant="small" style={{ color: tone === "warn" ? colors.danger700 : colors.watch700 }}>
        {children}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.mist100 },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 120 },
  section: { gap: spacing.sm },
  sectionTitle: { textTransform: "uppercase", letterSpacing: 0.6, marginLeft: spacing.xs },
  sectionCard: { gap: spacing.lg },
  field: { gap: 6 },
  required: { color: colors.danger700, fontFamily: fonts.semibold },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.mist300,
    borderRadius: radius.control,
    borderCurve: "continuous",
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.mist50,
  },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  inputError: { borderColor: colors.danger700 },
  errorText: { color: colors.danger700 },
  formError: { backgroundColor: colors.danger100, borderRadius: radius.control, padding: spacing.md },
  placeholder: { color: colors.inkMuted },
  dateRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  dateButton: { flex: 1, justifyContent: "center" },
  clear: { padding: spacing.sm },
  doneButton: { alignSelf: "flex-end", paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.mist300,
    backgroundColor: colors.white,
  },
  chipSelected: { backgroundColor: colors.navy900, borderColor: colors.navy900 },
  chipText: { fontSize: 14 },
  chipTextSelected: { color: colors.white },
  switchRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  notice: { borderRadius: radius.control, padding: spacing.md },
  noticeInfo: { backgroundColor: colors.watch100 },
  noticeWarn: { backgroundColor: colors.danger100 },
  saveButton: { paddingHorizontal: 4 },
  saveText: { color: "#ff9a45" },
  dim: { opacity: 0.5 },
});
