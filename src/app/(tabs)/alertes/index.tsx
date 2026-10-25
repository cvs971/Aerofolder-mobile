import { BellRing } from "lucide-react-native";

import { AttentionList } from "@/components/attention";
import { Button, ExpiryBadge, ListItem, useExpiryText } from "@/components/dossier";
import { recordHref } from "@/components/rubrics";
import { AppText, Card, Screen, SectionTitle } from "@/components/ui";
import { useAlertSettings } from "@/lib/alerts";
import { useData } from "@/lib/db";
import { STATUS_DISCLAIMER } from "@/lib/dossier/status";
import { useT } from "@/lib/i18n/locale";

/** Alertes : ce qui demande une action, puis toutes les échéances, et les rappels du téléphone. */
export default function AlertsScreen() {
  const t = useT();
  const expiry = useExpiryText();
  const attention = useData((r) => r.attention());
  const deadlines = useData((r) => r.deadlines());
  const settings = useAlertSettings();

  return (
    <Screen title={t("Alertes")} subtitle={t("Les échéances de votre licence, de vos qualifications et de vos formations.")}>
      <SectionTitle>{t("À traiter")}</SectionTitle>
      {attention.length === 0 ? (
        <Card>
          <AppText variant="muted">{t("Aucune alerte parmi les éléments renseignés.")}</AppText>
        </Card>
      ) : (
        <AttentionList items={attention} />
      )}

      <SectionTitle>{t("Toutes les échéances")}</SectionTitle>
      {deadlines.length === 0 ? (
        <Card>
          <AppText variant="muted">{t("Aucune échéance renseignée dans votre dossier.")}</AppText>
        </Card>
      ) : (
        <Card>
          {deadlines.map((d, i) => (
            <ListItem
              key={`${d.parentType}-${d.id}`}
              href={recordHref(d.parentType, d.id)}
              title={d.title}
              subtitle={expiry(d.expiresOn)}
              badge={<ExpiryBadge expiresOn={d.expiresOn} />}
              last={i === deadlines.length - 1}
            />
          ))}
        </Card>
      )}

      <SectionTitle>{t("Rappels sur le téléphone")}</SectionTitle>
      <Card>
        <AppText variant="muted">
          {settings.enabled ? t("Activés, à {h} h", { h: settings.hour }) : t("Désactivés : le téléphone ne vous prévient pas avant les échéances.")}
        </AppText>
      </Card>
      <Button label={t("Régler les rappels")} variant="secondary" icon={BellRing} href="/compte/rappels" />
      <AppText variant="small">{t(STATUS_DISCLAIMER)}</AppText>
    </Screen>
  );
}
