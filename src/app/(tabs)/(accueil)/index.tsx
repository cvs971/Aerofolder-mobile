import { LinearGradient } from "expo-linear-gradient";
import { Link, type Href } from "expo-router";
import { BadgeCheck, CloudUpload, FileText, GraduationCap, IdCard, ShieldCheck, Wrench, type LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";

import { CloudRestoreCard } from "@/components/cloud-restore-card";
import { AttentionList } from "@/components/attention";
import { Button, ListItem } from "@/components/dossier";
import { Notice } from "@/components/form";
import { recordHref } from "@/components/rubrics";
import { AppText, Card, NeutralIcon, PressableLink, Screen, SectionTitle } from "@/components/ui";
import { lastBackupAt } from "@/lib/backup";
import { useCloudStatus } from "@/lib/cloud";
import { useData } from "@/lib/db";
import { RUBRIC_COUNT } from "@/lib/db/repo";
import { simplifyLicenceCategories } from "@/lib/dossier/categories";
import type { ParentType } from "@/lib/dossier/constants";
import { daysUntil, STATUS_DISCLAIMER } from "@/lib/dossier/status";
import { useFormat, useT } from "@/lib/i18n/locale";
import { useProfile } from "@/lib/profile";
import { colors, fonts, radius, sky, spacing } from "@/theme";

const RUBRIC: Record<ParentType, { label: string; icon: LucideIcon }> = {
  licence: { label: "Licence", icon: IdCard },
  aprs: { label: "Carte APRS", icon: BadgeCheck },
  qualification: { label: "Qualification", icon: ShieldCheck },
  certificate: { label: "Formation", icon: GraduationCap },
  experience: { label: "Expérience", icon: Wrench },
  other_document: { label: "Autre document", icon: FileText },
};

function Stat({ href, label, value, detail, accent }: { href: Href; label: string; value: string; detail?: string; accent?: boolean }) {
  return (
    <PressableLink href={href} style={({ pressed }) => [styles.stat, pressed && styles.pressed]}>
      <AppText style={styles.statLabel} numberOfLines={2}>
        {label}
      </AppText>
      <AppText style={[styles.statValue, accent && styles.accent]}>{value}</AppText>
      {detail ? (
        <AppText style={styles.statDetail} numberOfLines={2}>
          {detail}
        </AppText>
      ) : null}
    </PressableLink>
  );
}

/**
 * Accueil, comme la version web : bandeau marine (bonjour, qualifications, chiffres clés), puis
 * « À traiter », « Derniers documents ajoutés » et le rappel de sauvegarde.
 */
export default function HomeScreen() {
  const t = useT();
  const fmt = useFormat();
  const profile = useProfile();
  const attention = useData((r) => r.attention());
  const summary = useData((r) => r.summary());
  const qualifications = useData((r) => r.list("qualifications", { archived: false }));
  const licence = useData((r) => r.list("licences", { archived: false })[0] ?? null);
  const recent = useData((r) => r.recentFiles(5));
  const fileTotal = useData((r) => r.allFiles().length);
  const lastBackup = lastBackupAt();
  const cloud = useCloudStatus();
  // Un dossier cloud tenu à jour vaut sauvegarde ; s'il est déconnecté, on le dit plutôt que de réclamer un ZIP.
  const cloudOk = Boolean(cloud.settings?.lastSync) && !cloud.error && daysUntil(cloud.settings!.lastSync!.slice(0, 10)) >= -30;
  const cloudLost = Boolean(cloud.settings) && Boolean(cloud.error);
  const backupDue = summary.filled > 0 && !cloudOk && (cloudLost || !lastBackup || daysUntil(lastBackup.slice(0, 10)) < -30);

  return (
    <Screen>
      <LinearGradient colors={sky.colors} start={sky.start} end={sky.end} style={styles.hero}>
        <LinearGradient colors={["rgba(255,122,18,0.18)", "rgba(255,122,18,0)"]} start={{ x: 1, y: 0 }} end={{ x: 0.3, y: 0.8 }} style={StyleSheet.absoluteFill} />
        {profile.first_name ? (
          <AppText style={styles.hello}>{t("Bonjour {name}", { name: profile.first_name })}</AppText>
        ) : (
          // Prénom pas encore saisi sur ce téléphone (il n'est pas synchronisé) : lien direct vers le profil.
          <Link href="/compte/profil" asChild>
            <Pressable accessibilityRole="link" style={styles.helloRow}>
              <AppText style={styles.hello}>{t("Bonjour")}</AppText>
              <AppText style={styles.helloLink}>{t("Ajouter mon prénom")}</AppText>
            </Pressable>
          </Link>
        )}
        {/* Licence sur sa propre ligne, au-dessus des qualifications qu'elle porte. */}
        <View style={styles.licenceRow}>
          {licence ? (
            <Link href={{ pathname: "/dossier/licences/[id]", params: { id: licence.id } }} asChild>
              <Pressable accessibilityRole="button" style={styles.cta}>
                <AppText style={styles.ctaText} numberOfLines={1}>
                  {`${t("Licence")} ${[licence.licence_number, simplifyLicenceCategories(licence.categories)].filter(Boolean).join(" · ")}`}
                </AppText>
              </Pressable>
            </Link>
          ) : (
            <Link href="/dossier/licences/form" asChild>
              <Pressable accessibilityRole="button" style={styles.cta}>
                <AppText style={styles.ctaText}>{t("Renseigner ma licence")}</AppText>
              </Pressable>
            </Link>
          )}
        </View>
        <View style={styles.chips}>
          {qualifications.slice(0, 6).map((q) => {
              const cats = simplifyLicenceCategories(q.categories);
              return (
                <Link key={q.id} href={{ pathname: "/dossier/qualifications/[id]", params: { id: q.id } }} asChild>
                  <Pressable accessibilityRole="button" style={styles.chip}>
                    <AppText style={styles.chipText} numberOfLines={1}>
                      {cats ? <AppText style={styles.chipCats}>{cats} · </AppText> : null}
                      {q.designation}
                    </AppText>
                  </Pressable>
                </Link>
              );
            })}
          {qualifications.length > 6 ? (
            <Link href="/dossier/qualifications" asChild>
              <Pressable accessibilityRole="button" style={styles.chip}>
                <AppText style={styles.chipText}>+{qualifications.length - 6}</AppText>
              </Pressable>
            </Link>
          ) : null}
        </View>
        <View style={styles.stats}>
          <Stat
            href="/dossier"
            label={t("À traiter")}
            value={String(attention.length)}
            accent={attention.length > 0}
            detail={attention.length === 0 ? t("Aucune alerte") : t(attention.length > 1 ? "éléments demandent attention" : "élément demande attention")}
          />
          <Stat href="/dossier" label={t("Rubriques renseignées")} value={`${summary.filled} / ${RUBRIC_COUNT}`} />
          <Stat href="/envoyer" label={t("Documents")} value={String(fileTotal)} detail={t("Envoyer par e-mail")} />
        </View>
      </LinearGradient>

      <CloudRestoreCard />

      {backupDue ? (
        <Card style={styles.gap}>
          <Notice tone="warn">
            {cloudLost
              ? t("Votre dossier cloud est déconnecté : les nouveaux fichiers n'y sont plus copiés.")
              : lastBackup
              ? t("Dernière sauvegarde il y a plus de 30 jours. Votre dossier n'existe que sur ce téléphone.")
              : t("Votre dossier n'existe que sur ce téléphone. Enregistrez une sauvegarde dans votre cloud.")}
          </Notice>
          <Button label={cloudLost ? t("Reconnecter le dossier") : t("Sauvegarder maintenant")} icon={CloudUpload} href="/compte/sauvegarde" variant="secondary" />
        </Card>
      ) : null}

      <SectionTitle>{t("À traiter")}</SectionTitle>
      {attention.length === 0 ? (
        <Card>
          <AppText variant="muted">{t("Aucune alerte parmi les éléments renseignés.")}</AppText>
        </Card>
      ) : (
        <>
          <AttentionList items={attention.slice(0, 4)} />
          {attention.length > 4 ? (
            <Link href="/dossier" style={styles.more}>
              <AppText variant="label" style={styles.moreText}>
                {t("Voir les {n} éléments", { n: attention.length })}
              </AppText>
            </Link>
          ) : null}
        </>
      )}

      <SectionTitle>{t("Derniers documents ajoutés")}</SectionTitle>
      {recent.length === 0 ? (
        <Card>
          <AppText variant="muted">{t("Aucun document ajouté pour l'instant.")}</AppText>
        </Card>
      ) : (
        <Card>
          {recent.map(({ file, title }, i) => (
            <View key={file.id} style={styles.recentRow}>
              <NeutralIcon icon={RUBRIC[file.parent_type].icon} />
              <View style={styles.flex}>
                <ListItem
                  href={recordHref(file.parent_type, file.parent_id)}
                  title={title}
                  subtitle={`${t(RUBRIC[file.parent_type].label)} · ${t("Ajouté le {date}", { date: fmt.date(file.added_at.slice(0, 10)) ?? "" })}`}
                  last={i === recent.length - 1}
                />
              </View>
            </View>
          ))}
        </Card>
      )}

      <AppText variant="small">{t(STATUS_DISCLAIMER)}</AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { borderRadius: 24, borderCurve: "continuous", overflow: "hidden", padding: spacing.lg, gap: spacing.md, boxShadow: "0 20px 40px -24px rgba(1, 28, 67, 0.8)" },
  hello: { fontFamily: fonts.medium, fontSize: 18, color: colors.mist200 },
  helloRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: spacing.sm },
  helloLink: { fontFamily: fonts.semibold, fontSize: 14, color: "#fdba74", textDecorationLine: "underline" },
  licenceRow: { flexDirection: "row" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { backgroundColor: "rgba(255,255,255,0.1)", borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, maxWidth: "100%" },
  chipText: { color: colors.white, fontFamily: fonts.semibold, fontSize: 12 },
  chipCats: { color: "#fdba74", fontFamily: fonts.bold, fontSize: 12 },
  cta: { backgroundColor: colors.orange500, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 8 },
  ctaText: { color: colors.white, fontFamily: fonts.bold },
  stats: { flexDirection: "row", gap: spacing.sm },
  stat: { flex: 1, minWidth: 0, backgroundColor: "rgba(255,255,255,0.07)", borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", borderRadius: 14, padding: 10 },
  statLabel: { color: colors.mist300, fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14 },
  statValue: { color: colors.white, fontFamily: fonts.bold, fontSize: 22, marginTop: 2 },
  statDetail: { color: colors.mist200, fontSize: 11, lineHeight: 14, marginTop: 2 },
  accent: { color: "#ff9a45" },
  pressed: { opacity: 0.7 },
  gap: { gap: spacing.md },
  more: { marginLeft: spacing.xs },
  moreText: { color: colors.navy800, textDecorationLine: "underline" },
  recentRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
});
