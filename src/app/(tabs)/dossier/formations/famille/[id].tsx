import { Link, useLocalSearchParams } from "expo-router";
import { Settings2 } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { CertificateCard } from "@/components/certificate-card";
import { Badge, Button } from "@/components/dossier";
import { NotFound } from "@/components/not-found";
import { Collapsible, EmptyStep, StatusLine, TimelineItem, TimelineTitle, TrackHeader } from "@/components/suivi";
import { AppText, Screen } from "@/components/ui";
import { useData } from "@/lib/db";
import { describeMonths, familyExpiry, REFERENCE_VERIFIED_ON } from "@/lib/dossier/families";
import { certificateGroup, expiryStatus, STATUS_DISCLAIMER } from "@/lib/dossier/status";
import { useFormat, useT } from "@/lib/i18n/locale";
import { colors, spacing } from "@/theme";

/**
 * Fiche d'une famille de formation (comme la version web) : un en-tête qui donne l'état en un coup
 * d'œil, puis la frise : formation(s) initiale(s), recyclages actuels, archives.
 */
export default function FamilyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const fmt = useFormat();
  const family = useData((r) => r.families().find((f) => f.id === id));
  const families = useData((r) => r.families());
  const certs = useData((r) => r.familyCertificates(id));
  const files = useData((r) => r.fileCounts());
  if (!family) return <NotFound />;

  const initial = certs.filter((c) => certificateGroup(c) === "initial");
  const current = certs.filter((c) => certificateGroup(c) === "current");
  const archive = certs.filter((c) => certificateGroup(c) === "archive");
  const recurrentCount = certs.filter((c) => c.kind === "recurrent").length;
  // État de la famille, même règle que les qualifications : le recyclage en cours le plus récent (même expiré),
  // sinon la formation initiale la plus récente ; échéance calculée avec la périodicité si elle n'est pas saisie.
  const latest = certs.find((c) => c.kind === "recurrent" && !c.archived_at);
  const due = familyExpiry(certs, family.recurrenceMonths);
  const status = expiryStatus(due.expiresOn);
  const firstInitial = initial[initial.length - 1];
  const nameOf = (fid: string) => families.find((f) => f.id === fid)?.name;
  const others = (familyIds: string[]) => familyIds.filter((f) => f !== id).map((f) => nameOf(f)).filter((n): n is string => Boolean(n)).map((n) => t(n));
  const add = (type: "initial" | "recurrent") => ({ pathname: "/dossier/formations/form", params: { family: id, type } }) as const;
  // Certificat qui fait l'état de la famille : son échéance calculée (périodicité) s'affiche s'il n'en a pas.
  const card = (c: (typeof certs)[number]) => (
    <CertificateCard c={c.id === due.cert?.id && !c.expires_on ? { ...c, expires_on: due.expiresOn } : c} editHref={{ pathname: "/dossier/formations/form", params: { id: c.id } }} linkedNames={others(c.family_ids)} hasFile={files.has(c.id)} />
  );
  const ref = family.reference;

  return (
    <Screen back={t("Formations")}>
      {!family.visible ? <AppText variant="small">{t("Cette famille est masquée de votre liste. Ses certificats sont conservés.")}</AppText> : null}

      <TrackHeader
        title={t(family.name)}
        subtitle={family.description ? t(family.description) : null}
        badges={
          <>
            {family.source === "custom" ? <Badge label={t("Famille personnalisée")} tone="idle" /> : <Badge label={t("Famille proposée")} tone="watch" />}
            {family.source === "personal" ? <Badge label={t("Modifiée par vous")} tone="watch" /> : null}
          </>
        }
        state={due.source ? <StatusLine status={status} /> : <AppText style={styles.state}>{t("Aucun certificat")}</AppText>}
        stateDetail={
          (due.expiresOn ? t("Échéance {date}", { date: fmt.date(due.expiresOn) ?? "" }) : t("Aucune échéance renseignée")) +
          (due.source === "recurrent" ? ` · ${t("dernier recyclage")}` : due.source === "initial" ? ` · ${t("formation initiale")}` : "")
        }
        stats={[
          latest ? { label: t("Dernier recyclage"), value: fmt.dateShort(latest.trained_on) ?? "—" } : { label: t("Initiale"), value: fmt.dateShort(firstInitial?.trained_on) ?? "—" },
          { label: t("Périodicité"), value: family.recurrenceMonths !== null ? t("{m} mois", { m: family.recurrenceMonths }) : "—" },
          { label: t("Recyclages"), value: String(recurrentCount) },
        ]}
        action={{ label: t("Ajouter un recyclage"), href: add("recurrent") }}
      />

      <TimelineTitle>{t("Historique")}</TimelineTitle>
      <View>
        {initial.length === 0 ? (
          <TimelineItem marker="empty">
            <EmptyStep
              title={t("Aucune formation initiale enregistrée")}
              text={t("La formation initiale reste toujours accessible, même ancienne. Sa conservation et sa validité sont indiquées séparément.")}
              action={<Button label={t("Ajouter la formation initiale")} variant="secondary" href={add("initial")} />}
            />
          </TimelineItem>
        ) : (
          initial.map((c, i) => (
            <TimelineItem key={c.id} marker="initial">
              {card(c)}
              {i === initial.length - 1 ? (
                <Link href={add("initial")} style={styles.link}>
                  <AppText variant="label" style={styles.linkText}>
                    {t("Ajouter une autre formation initiale")}
                  </AppText>
                </Link>
              ) : null}
            </TimelineItem>
          ))
        )}

        {current.length === 0 ? (
          <TimelineItem marker="empty">
            <EmptyStep title={t("Aucun recyclage en cours")} text={t("Ajoutez le dernier recyclage de cette famille avec sa date d'échéance, si elle figure sur le certificat.")} />
          </TimelineItem>
        ) : (
          current.map((c) => (
            <TimelineItem key={c.id} marker="current">
              {card(c)}
            </TimelineItem>
          ))
        )}

        <TimelineItem marker="past" last>
          <Collapsible title={t("Archives")} count={archive.length}>
            {archive.length === 0 ? (
              <AppText variant="small">{t("Aucun certificat archivé. Les recyclages remplacés ou archivés sont conservés ici.")}</AppText>
            ) : (
              archive.map((c) => <View key={c.id}>{card(c)}</View>)
            )}
          </Collapsible>
        </TimelineItem>
      </View>

      <Button label={t("Paramètres de la famille")} variant="secondary" icon={Settings2} href={{ pathname: "/dossier/formations/famille/reglages", params: { id } }} />

      <Collapsible title={t("Informations")}>
        <AppText variant="small">
          {family.recurrenceMonths !== null ? t("Périodicité paramétrée : {period}", { period: describeMonths(family.recurrenceMonths, t) }) : t("Aucune périodicité paramétrée")}
          {ref && family.source === "personal" && ref.recurrenceMonths !== null ? ` ${t("(référence : {period})", { period: describeMonths(ref.recurrenceMonths, t) })}` : ""}
        </AppText>
        {ref ? (
          <>
            <AppText variant="label">{t("Périmètre et source de la référence")}</AppText>
            <AppText variant="small">{t(ref.scope)}</AppText>
            <AppText variant="small">
              {t("Source :")} {t(ref.source)}
            </AppText>
            <AppText variant="small">
              {t("Référence relevée le {date}. À vérifier auprès de votre organisme et de la réglementation en vigueur avant tout usage.", {
                date: fmt.date(REFERENCE_VERIFIED_ON) ?? REFERENCE_VERIFIED_ON,
              })}
            </AppText>
          </>
        ) : null}
        <AppText variant="small">{t(STATUS_DISCLAIMER)}</AppText>
      </Collapsible>
    </Screen>
  );
}


const styles = StyleSheet.create({
  state: { fontSize: 18, fontWeight: "600", color: colors.ink },
  link: { marginTop: spacing.sm, marginLeft: spacing.xs },
  linkText: { color: colors.navy800, textDecorationLine: "underline" },
});
