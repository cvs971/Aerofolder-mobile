import { type Href } from "expo-router";
import { ChevronDown, Paperclip, Plus } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { ExpiryStatus, StatusTone } from "@/lib/dossier/status";
import { useFormat, useT } from "@/lib/i18n/locale";
import { colors, fonts, radius, spacing } from "@/theme";

import { Badge, Button, CELL_STYLE, type CellState } from "./dossier";
import { AppText, TitleActions, type TitleRemove } from "./ui";

/**
 * Briques du suivi, reprises de la version web (fiches famille, qualification et matériel) :
 * un en-tête qui donne l'état en un coup d'œil, puis une frise verticale de l'historique.
 */

const DOT: Record<StatusTone, string> = {
  ok: colors.ok700,
  watch: colors.watch700,
  warn: colors.orange500,
  danger: colors.danger700,
  expired: "#dc2626",
  idle: colors.mist300,
};

/** Ligne d'état : pastille, statut, délai. Expiré : badge rouge vif et délai en rouge, pour être vus immédiatement. */
export function StatusLine({ status }: { status: ExpiryStatus }) {
  const t = useT();
  const fmt = useFormat();
  const expired = status.key === "expired";
  return (
    <View style={styles.statusLine}>
      {expired ? (
        <Badge label={t(status.label)} tone="expired" />
      ) : (
        <>
          <View style={[styles.dot, { backgroundColor: DOT[status.tone] }]} />
          <AppText style={styles.statusLabel}>{t(status.label)}</AppText>
        </>
      )}
      {status.days !== null ? <AppText style={expired ? styles.redSmall : styles.muted}>· {fmt.days(status.days)}</AppText> : null}
    </View>
  );
}

export type Stat = { label: string; value: string };

/** En-tête d'une fiche suivie : titre, sous-titre, badges, état, trois chiffres clés, action principale. */
export function TrackHeader({
  title,
  subtitle,
  badges,
  state,
  stateDetail,
  stats,
  action,
  edit,
  remove,
}: {
  title: string;
  subtitle?: string | null;
  badges?: ReactNode;
  state: ReactNode;
  stateDetail?: string | null;
  stats: Stat[];
  action?: { label: string; href: Href } | null;
  edit?: { href: Href; label: string } | null;
  remove?: TitleRemove | null;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <AppText style={[styles.headerTitle, styles.titleText]}>{title}</AppText>
        <TitleActions edit={edit} remove={remove} />
      </View>
      {subtitle ? <AppText variant="small">{subtitle}</AppText> : null}
      {badges ? <View style={styles.badges}>{badges}</View> : null}
      <View style={styles.state}>
        {state}
        {stateDetail ? <AppText variant="small">{stateDetail}</AppText> : null}
      </View>
      <View style={styles.stats}>
        {stats.map((s) => (
          <View key={s.label} style={styles.stat}>
            <AppText style={styles.statLabel} numberOfLines={1}>
              {s.label.toUpperCase()}
            </AppText>
            <AppText style={styles.statValue} numberOfLines={1}>
              {s.value}
            </AppText>
          </View>
        ))}
      </View>
      {action ? <Button label={action.label} href={action.href} icon={Plus} /> : null}
    </View>
  );
}

export function TimelineTitle({ children }: { children: string }) {
  return (
    <View style={styles.timelineTitle}>
      <View style={styles.orangeDot} />
      <AppText variant="small" style={styles.upper}>
        {children}
      </AppText>
    </View>
  );
}

type Marker = "current" | "past" | "initial" | "entry" | "empty";

/** Étape de la frise : pastille à gauche, trait vertical qui relie les étapes. */
export function TimelineItem({ marker, last, children }: { marker: Marker; last?: boolean; children: ReactNode }) {
  return (
    <View style={styles.item}>
      <View style={styles.rail}>
        {!last ? <View style={styles.line} /> : null}
        <View style={styles.markerBox}>
          <View style={MARKERS[marker]} />
        </View>
      </View>
      <View style={[styles.itemBody, !last && styles.itemGap]}>{children}</View>
    </View>
  );
}

/** Étape vide : cadre en pointillés, avec une action facultative. */
export function EmptyStep({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <View style={styles.emptyStep}>
      <AppText variant="label">{title}</AppText>
      <AppText variant="small">{text}</AppText>
      {action}
    </View>
  );
}

/** Carte qui se déplie sur place (« Détails et fichiers »). */
export function ExpandableCard({
  summary,
  label,
  highlight,
  state = null,
  children,
}: {
  summary: ReactNode;
  label: string;
  highlight?: boolean;
  /** Couleur de la carte : verte si valide, rouge si expirée (remplace la mise en avant orange). */
  state?: CellState;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const cell = state ? { backgroundColor: CELL_STYLE[state].backgroundColor, borderColor: CELL_STYLE[state].borderColor, borderWidth: 1 } : null;
  return (
    <View style={[styles.card, highlight && !state && styles.highlight, cell]}>
      <View style={styles.cardSummary}>{summary}</View>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.toggle}>
        <AppText variant="label" style={styles.toggleText}>
          {label}
        </AppText>
        <ChevronDown size={16} color={colors.navy800} style={open ? styles.flip : undefined} />
      </Pressable>
      {open ? <View style={styles.cardBody}>{children}</View> : null}
    </View>
  );
}

/** Section repliée par défaut (Archives, Informations). */
export function Collapsible({ title, count, children, initiallyOpen }: { title: string; count?: number; children: ReactNode; initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(Boolean(initiallyOpen));
  return (
    <View style={styles.card}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.collapsibleHead}>
        <AppText variant="label">
          {title}
          {count !== undefined ? <AppText variant="muted"> ({count})</AppText> : null}
        </AppText>
        <ChevronDown size={16} color={colors.inkMuted} style={open ? styles.flip : undefined} />
      </Pressable>
      {open ? <View style={styles.cardBody}>{children}</View> : null}
    </View>
  );
}

/** Pastille « Actuel » d'un recyclage en cours. */
export function CurrentPill() {
  const t = useT();
  return (
    <View style={styles.pill}>
      <AppText style={styles.pillText}>{t("Actuel").toUpperCase()}</AppText>
    </View>
  );
}

/** Ligne « date · organisme · niveau » avec trombone si un fichier est joint. */
export function MetaLine({ parts, hasFile }: { parts: (string | null | undefined)[]; hasFile?: boolean }) {
  const t = useT();
  return (
    <View style={styles.metaLine}>
      <AppText variant="small" style={styles.flexShrink}>
        {parts.filter(Boolean).join(" · ")}
      </AppText>
      {hasFile ? <Paperclip size={13} color={colors.inkMuted} accessibilityLabel={t("Fichier joint")} /> : null}
    </View>
  );
}

/** Statut d'une échéance avec sa date, et « Justificatif manquant » si aucun fichier. */
export function ExpiryRow({ status, expiresOn, missingFile }: { status: ExpiryStatus; expiresOn: string | null; missingFile?: boolean }) {
  const t = useT();
  const fmt = useFormat();
  return (
    <View style={styles.expiryRow}>
      {expiresOn ? (
        <>
          <Badge label={t(status.label)} tone={status.tone} />
          <AppText variant="small">{t("Échéance {date}", { date: fmt.date(expiresOn) ?? "" })}</AppText>
        </>
      ) : (
        <AppText variant="small">{t("Aucune échéance renseignée")}</AppText>
      )}
      {missingFile ? <Badge label={t("Justificatif manquant")} tone="idle" /> : null}
    </View>
  );
}

const MARKERS = StyleSheet.create({
  current: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.orange500, borderWidth: 3, borderColor: "#ffe2c8" },
  entry: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.navy900, borderWidth: 3, borderColor: colors.mist100 },
  past: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.mist300 },
  initial: { width: 11, height: 11, borderRadius: 2, backgroundColor: colors.navy900, transform: [{ rotate: "45deg" }] },
  empty: { width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderStyle: "dashed", borderColor: colors.mist300 },
});

const styles = StyleSheet.create({
  statusLine: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusLabel: { fontFamily: fonts.semibold, fontSize: 18, color: colors.ink },
  redSmall: { color: "#dc2626", fontFamily: fonts.medium },
  muted: { color: colors.inkMuted },
  header: {
    backgroundColor: "#eef4fd",
    borderRadius: radius.card,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: "#d5e3f8",
    padding: spacing.lg,
    gap: spacing.sm,
  },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  titleText: { flex: 1 },
  headerTitle: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 27, color: colors.navy950, letterSpacing: -0.3 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  state: { marginTop: spacing.sm, gap: 2 },
  stats: { flexDirection: "row", gap: spacing.sm, marginVertical: spacing.sm },
  stat: { flex: 1, minWidth: 0, backgroundColor: colors.white, borderRadius: 14, borderWidth: 1, borderColor: "#d5e3f8", paddingHorizontal: 10, paddingVertical: 8 },
  statLabel: { fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 0.8, color: colors.inkMuted },
  statValue: { fontFamily: fonts.semibold, fontSize: 16, color: colors.navy950, marginTop: 2 },
  timelineTitle: { flexDirection: "row", alignItems: "center", gap: 8, marginLeft: spacing.xs },
  orangeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.orange500 },
  upper: { textTransform: "uppercase", letterSpacing: 1.4, fontSize: 12 },
  item: { flexDirection: "row", gap: spacing.md },
  rail: { width: 20, alignItems: "center" },
  line: { position: "absolute", top: 22, bottom: 0, width: 1, backgroundColor: colors.mist300 },
  markerBox: { height: 44, justifyContent: "center", alignItems: "center" },
  itemBody: { flex: 1, minWidth: 0 },
  itemGap: { paddingBottom: spacing.md },
  emptyStep: { borderWidth: 2, borderStyle: "dashed", borderColor: colors.mist300, borderRadius: 16, padding: spacing.md, gap: 4 },
  card: { backgroundColor: colors.white, borderRadius: radius.card, borderCurve: "continuous", borderWidth: StyleSheet.hairlineWidth, borderColor: colors.mist200, overflow: "hidden" },
  highlight: { borderWidth: 1, borderColor: "rgba(255, 154, 69, 0.6)" },
  cardSummary: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: 4 },
  toggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.mist200,
  },
  toggleText: { color: colors.navy800, fontSize: 14 },
  flip: { transform: [{ rotate: "180deg" }] },
  cardBody: { backgroundColor: colors.mist50, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.mist200, padding: spacing.md, gap: spacing.md },
  collapsibleHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48, paddingHorizontal: spacing.lg },
  pill: { backgroundColor: colors.orange500, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  pillText: { color: colors.white, fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.8 },
  metaLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  flexShrink: { flexShrink: 1 },
  expiryRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 2 },
});
