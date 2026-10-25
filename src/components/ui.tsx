import { Image } from "expo-image";
import { router, Stack, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowLeft, Pencil, Plus, Trash2, type LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from "react-native";

import { AppHeader } from "./app-header";

import { cardShadow, colors, fonts, radius, rubricTints, spacing, type Rubric } from "@/theme";

type Variant = "title" | "heading" | "body" | "label" | "muted" | "small";

const variants = StyleSheet.create({
  title: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, color: colors.ink, letterSpacing: -0.4 },
  heading: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, color: colors.ink },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, color: colors.ink },
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.ink },
  muted: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.inkMuted },
  small: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.inkMuted },
});

export function AppText({ variant = "body", style, ...props }: TextProps & { variant?: Variant }) {
  return <Text {...props} style={[variants[variant], style]} />;
}

export type PageAction = { label: string; href: Href; icon?: LucideIcon };

/**
 * Écran de l'app, mis en page comme le site web : bandeau marine, puis (facultatif) lien de retour,
 * titre de page, sous-titre et bouton orange, séparés du contenu par un filet.
 */
export function Screen({
  children,
  title,
  subtitle,
  back,
  action,
  edit,
  remove,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string | null;
  /** Libellé du lien de retour (« ← Formations ») ; il ramène à l'écran précédent. */
  back?: string;
  action?: PageAction | null;
  /** Formulaire de modification : affiche un crayon à droite du titre. */
  edit?: { href: Href; label: string } | null;
  /** Suppression de la fiche : affiche une corbeille à côté du crayon. */
  remove?: TitleRemove | null;
}) {
  const Icon = action?.icon ?? Plus;
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      <AppHeader />
      <ScrollView style={styles.screen} contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
        {back ? (
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.navigate("/"))} accessibilityRole="link" hitSlop={8} style={styles.back}>
            <ArrowLeft size={18} color={colors.navy800} />
            <AppText variant="label" style={styles.backText}>
              {back}
            </AppText>
          </Pressable>
        ) : null}
        {title ? (
          <View style={styles.pageTop}>
            <View style={styles.titleRow}>
              <AppText style={[styles.pageTitle, styles.titleText]}>{title}</AppText>
              <TitleActions edit={edit} remove={remove} />
            </View>
            {subtitle ? <AppText style={styles.pageSubtitle}>{subtitle}</AppText> : null}
            {action ? (
              <PressableLink href={action.href} style={({ pressed }) => [styles.pageAction, pressed && styles.pressed]}>
                <Icon size={15} color={colors.navy950} strokeWidth={2.6} />
                <AppText variant="label" style={styles.pageActionText}>
                  {action.label}
                </AppText>
              </PressableLink>
            ) : null}
          </View>
        ) : null}
        {children}
      </ScrollView>
    </View>
  );
}

/**
 * Zone appuyable qui ouvre un écran. À préférer à `<Link asChild>` autour d'un Pressable dont le style
 * dépend de l'appui : Link fusionne les styles en objet et perd alors tout le style (bouton invisible).
 */
export function PressableLink({ href, ...props }: Omit<PressableProps, "onPress"> & { href: Href }) {
  return <Pressable accessibilityRole="button" {...props} onPress={() => router.push(href)} />;
}

/** Petit crayon à côté d'un titre : ouvre le formulaire de modification de la fiche. */
export function EditPencil({ href, label }: { href: Href; label: string }) {
  return (
    <PressableLink href={href} accessibilityLabel={label} hitSlop={8} style={({ pressed }) => [styles.pencil, pressed && styles.pressed]}>
      <Pencil size={17} color={colors.navy800} strokeWidth={2.2} />
    </PressableLink>
  );
}

export type TitleRemove = { label: string; onPress: () => void };

/** Petite corbeille à côté d'un titre : supprime la fiche (après confirmation, gérée par `onPress`). */
export function DeleteIcon({ label, onPress }: TitleRemove) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8} style={({ pressed }) => [styles.pencil, styles.trash, pressed && styles.pressed]}>
      <Trash2 size={17} color={colors.danger700} strokeWidth={2.2} />
    </Pressable>
  );
}

/** Crayon (modifier) et corbeille (supprimer) alignés à droite d'un titre. */
export function TitleActions({ edit, remove }: { edit?: { href: Href; label: string } | null; remove?: TitleRemove | null }) {
  if (!edit && !remove) return null;
  return (
    <View style={styles.titleActions}>
      {edit ? <EditPencil href={edit.href} label={edit.label} /> : null}
      {remove ? <DeleteIcon {...remove} /> : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Titre de section du site web : point orange, capitales espacées. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <View style={styles.sectionDot} />
      <AppText variant="small" style={styles.sectionTitle}>
        {children}
      </AppText>
    </View>
  );
}

/** Pastille d'icône teintée selon la rubrique (identité, jamais un état). */
export function RubricIcon({ icon: Icon, rubric }: { icon: LucideIcon; rubric: Rubric }) {
  const tint = rubricTints[rubric];
  return (
    <View style={[styles.pastille, { backgroundColor: tint.bg }]}>
      <Icon size={20} color={tint.fg} strokeWidth={2.2} />
    </View>
  );
}

export function NeutralIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <View style={[styles.pastille, { backgroundColor: colors.mist100 }]}>
      <Icon size={20} color={colors.navy800} strokeWidth={2.2} />
    </View>
  );
}

/** Ligne de liste : icône, titre, détail et élément de droite facultatif. */
export function Row({
  leading,
  title,
  detail,
  trailing,
  last,
  titleStyle,
}: {
  leading?: ReactNode;
  title: string;
  detail?: string;
  trailing?: ReactNode;
  last?: boolean;
  titleStyle?: StyleProp<TextStyle>;
}) {
  return (
    <View style={[styles.row, !last && styles.rowDivider]}>
      {leading}
      <View style={styles.rowText}>
        <AppText variant="label" style={titleStyle}>
          {title}
        </AppText>
        {detail ? <AppText variant="small">{detail}</AppText> : null}
      </View>
      {trailing}
    </View>
  );
}

/** Logo fourni dans le cahier des charges, réutilisé sans modification de forme. */
export function Logo({ width = 180 }: { width?: number }) {
  return (
    <Image
      source={require("@/assets/images/logo.png")}
      style={{ width, aspectRatio: 1964 / 348 }}
      contentFit="contain"
      accessibilityLabel="AeroFolder"
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.mist100 },
  screenContent: { padding: spacing.lg, paddingTop: spacing.xl, gap: spacing.lg, paddingBottom: 120 },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.card,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: "rgba(1, 28, 67, 0.08)",
    padding: spacing.lg,
    ...cardShadow,
  },
  sectionRow: { flexDirection: "row", alignItems: "center", gap: 8, marginLeft: spacing.xs, marginBottom: -spacing.xs },
  sectionDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.orange500 },
  sectionTitle: { textTransform: "uppercase", letterSpacing: 1.7, fontSize: 12, fontFamily: fonts.semibold },
  back: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginBottom: -spacing.xs },
  backText: { color: colors.navy800 },
  pageTop: { gap: 4, paddingBottom: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.mist200 },
  pageTitle: { fontFamily: fonts.semibold, fontSize: 21, lineHeight: 26, color: colors.navy950, letterSpacing: -0.3 },
  pageSubtitle: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, color: colors.inkMuted },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  titleText: { flex: 1 },
  titleActions: { flexDirection: "row", gap: spacing.sm },
  trash: { borderColor: colors.danger100 },
  pencil: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.mist300,
  },
  pageAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    alignSelf: "flex-start",
    marginTop: spacing.md,
    minHeight: 40,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.control,
    backgroundColor: colors.navy100,
    borderWidth: 1.5,
    borderColor: colors.navy900,
  },
  pageActionText: { color: colors.navy950 },
  pressed: { opacity: 0.75 },
  pastille: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.mist200 },
  rowText: { flex: 1, gap: 2 },
});
