import { router, type Href } from "expo-router";
import { ChevronRight, Paperclip, Plus, type LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";

import { expiryStatus, type StatusTone } from "@/lib/dossier/status";
import { useFormat, useT } from "@/lib/i18n/locale";
import { colors, fonts, radius, spacing } from "@/theme";

import { AppText, Card, PressableLink } from "./ui";

const TONES: Record<StatusTone, { fg: string; bg: string }> = {
  ok: { fg: colors.ok700, bg: colors.ok100 },
  watch: { fg: colors.watch700, bg: colors.watch100 },
  warn: { fg: "#b84d08", bg: colors.orange50 },
  danger: { fg: colors.danger700, bg: colors.danger100 },
  expired: { fg: colors.white, bg: "#dc2626" },
  idle: { fg: colors.idle700, bg: colors.idle100 },
};

/** Pastille d'état du site web : point de couleur, texte gras, liseré de la même teinte. */
export function Badge({ label, tone }: { label: string; tone: StatusTone }) {
  const c = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: c.bg, borderColor: tone === "expired" ? "transparent" : c.fg + "38" }]}>
      <View style={[styles.badgeDot, { backgroundColor: tone === "expired" ? "rgba(255,255,255,0.85)" : c.fg }]} />
      <AppText variant="small" style={[styles.badgeText, { color: c.fg }]}>
        {label}
      </AppText>
    </View>
  );
}

/** Statut calculé sur la date saisie (jamais une vérification de conformité). */
export function ExpiryBadge({ expiresOn }: { expiresOn: string | null }) {
  const t = useT();
  const s = expiryStatus(expiresOn);
  return <Badge label={t(s.label)} tone={s.tone} />;
}

/** Échéance en clair : « 12 mars 2027 · Dans 141 jours ». */
export function useExpiryText() {
  const fmt = useFormat();
  return (expiresOn: string | null) => {
    if (!expiresOn) return null;
    const s = expiryStatus(expiresOn);
    return [fmt.date(expiresOn), fmt.days(s.days)].filter(Boolean).join(" · ");
  };
}

/** Ligne de liste qui ouvre une fiche. */
/**
 * État de couleur d'une cellule (même règle que la version PC) : verte si valide (y compris « À surveiller »),
 * rouge dès qu'il faut renouveler (« À renouveler », « Urgent », « Expiré »), neutre sans échéance.
 */
export type CellState = "ok" | "expired" | null;
const CELL_OK = new Set(["valid", "watch"]);
const CELL_RED = new Set(["renew", "urgent", "expired"]);
export function cellState(status: { key: string } | null | undefined): CellState {
  return status && CELL_OK.has(status.key) ? "ok" : status && CELL_RED.has(status.key) ? "expired" : null;
}

export const CELL_STYLE = {
  ok: { backgroundColor: "#e6f6ec", borderColor: "rgba(15, 109, 56, 0.35)", stripe: "#16a34a" },
  expired: { backgroundColor: "#fde8e5", borderColor: "rgba(220, 38, 38, 0.45)", stripe: "#dc2626" },
} as const;

export function ListItem({
  href,
  title,
  subtitle,
  badge,
  files,
  footer,
  last,
  state = null,
}: {
  href: Href;
  title: string;
  subtitle?: string | null;
  badge?: ReactNode;
  files?: number;
  /** Contenu sous la ligne, hors du lien (ex. les fichiers de la fiche, chacun ouvrable). */
  footer?: ReactNode;
  last?: boolean;
  /** Couleur de la ligne : verte si valide, rouge si expirée. */
  state?: CellState;
}) {
  const cell = state ? [styles.cell, { backgroundColor: CELL_STYLE[state].backgroundColor, borderLeftColor: CELL_STYLE[state].stripe }] : null;
  const link = (
    <PressableLink href={href} style={({ pressed }) => [styles.item, !last && !footer && styles.divider, !footer && cell, pressed && styles.pressed]}>
        <View style={styles.itemText}>
          <AppText variant="label" numberOfLines={2}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="small" numberOfLines={3}>
              {subtitle}
            </AppText>
          ) : null}
          {badge || files ? (
            <View style={styles.meta}>
              {badge}
              {files ? (
                <View style={styles.files}>
                  <Paperclip size={13} color={colors.inkMuted} />
                  <AppText variant="small">{files}</AppText>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
        <ChevronRight size={18} color={colors.mist300} />
    </PressableLink>
  );
  if (!footer) return link;
  return (
    <View style={[styles.withFooter, !last && styles.divider, cell]}>
      {link}
      {footer}
    </View>
  );
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <Card style={styles.empty}>
      <Icon size={32} color={colors.navy500} strokeWidth={1.8} />
      <AppText variant="heading" style={styles.center}>
        {title}
      </AppText>
      <AppText variant="muted" style={styles.center}>
        {text}
      </AppText>
      {action}
    </Card>
  );
}

export function Button({
  label,
  onPress,
  href,
  variant = "primary",
  icon: Icon,
}: {
  label: string;
  onPress?: () => void;
  href?: Href;
  variant?: "primary" | "secondary" | "danger";
  icon?: LucideIcon;
}) {
  const fg = variant === "primary" ? colors.navy950 : variant === "danger" ? colors.danger700 : colors.navy900;
  return (
    <Pressable
      onPress={href ? () => router.push(href) : onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, styles[variant], pressed && styles.pressed]}>
      {Icon ? <Icon size={18} color={fg} strokeWidth={2.2} /> : null}
      <AppText variant="label" style={{ color: fg }}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function AddButton({ label, href }: { label: string; href: Href }) {
  return <Button label={label} href={href} icon={Plus} />;
}

/** Champs d'une fiche en lecture : seuls les champs renseignés sont affichés. */
export function Details({ rows }: { rows: [string, string | null | undefined][] }) {
  const shown = rows.filter((r): r is [string, string] => Boolean(r[1]));
  if (shown.length === 0) return null;
  return (
    <Card>
      {shown.map(([label, value], i) => (
        <View key={label} style={[styles.detail, i < shown.length - 1 && styles.divider]}>
          <AppText variant="small">{label}</AppText>
          <AppText selectable>{value}</AppText>
        </View>
      ))}
    </Card>
  );
}

/** Confirmation avant une action irréversible. */
export function confirmDestructive(o: { title: string; message: string; confirm: string; cancel: string; onConfirm: () => void }) {
  Alert.alert(o.title, o.message, [
    { text: o.cancel, style: "cancel" },
    { text: o.confirm, style: "destructive", onPress: o.onConfirm },
  ]);
}

const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderRadius: radius.pill, borderWidth: 1, paddingLeft: 8, paddingRight: 10, paddingVertical: 3 },
  badgeDot: { width: 7, height: 7, borderRadius: 4 },
  badgeText: { fontSize: 13, lineHeight: 16, fontFamily: fonts.bold },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.mist200 },
  itemText: { flex: 1, gap: 3 },
  meta: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: 2 },
  files: { flexDirection: "row", alignItems: "center", gap: 3 },
  pressed: { opacity: 0.6 },
  // Ligne colorée : elle s'étend jusqu'aux bords de la carte, filet de couleur à gauche.
  cell: { marginHorizontal: -spacing.lg, paddingHorizontal: spacing.lg - 4, borderLeftWidth: 4 },
  withFooter: { paddingBottom: spacing.sm },
  empty: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xl },
  center: { textAlign: "center" },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.control,
    borderCurve: "continuous",
  },
  primary: { backgroundColor: colors.navy100, borderWidth: 1.5, borderColor: colors.navy900 },
  secondary: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.mist300 },
  danger: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.danger100 },
  detail: { paddingVertical: spacing.sm, gap: 2 },
});
