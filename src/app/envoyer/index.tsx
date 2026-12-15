import { Archive, CheckSquare, Mail, Paperclip, Square } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";

import { Badge, Button, EmptyState } from "@/components/dossier";
import { Notice } from "@/components/form";
import { AppText, Card, Screen, SectionTitle } from "@/components/ui";
import { useData } from "@/lib/db";
import { useFormat, useT } from "@/lib/i18n/locale";
import { composeMail, mailAvailable, SendError, shareAsZip, shareSingle } from "@/lib/send";
import { attachmentsFor, MAIL_WARN_BYTES, mailBody, sendableRecords, totalBytes } from "@/lib/send/plan";
import { backupLabels } from "@/lib/backup";
import { colors, fonts, radius, spacing } from "@/theme";

/** Dans le navigateur, pas d'e-mail avec pièces jointes : l'envoi passe par le menu de partage. */
const WEB = Platform.OS === "web";

export default function SendScreen() {
  const t = useT();
  const fmt = useFormat();
  const records = useData((r) => sendableRecords(r.exportSnapshot()));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showArchived, setShowArchived] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("");
  const [busy, setBusy] = useState(false);
  const rubric = backupLabels(t).rubric;

  // Une sélection ne garde que les fichiers qui existent encore.
  const existing = new Set(records.flatMap((r) => r.files.map((f) => f.id)));
  const chosen = new Set([...selected].filter((id) => existing.has(id)));
  const attachments = attachmentsFor(records, chosen);
  const size = totalBytes(attachments);
  const shown = records.filter((r) => showArchived || !r.archived);

  const toggle = (ids: string[], on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  async function run(task: () => Promise<void>) {
    setBusy(true);
    try {
      await task();
    } catch (e) {
      Alert.alert(t("L'envoi n'a pas pu être préparé."), e instanceof SendError ? t(e.message) : undefined);
    } finally {
      setBusy(false);
    }
  }

  const mail = () =>
    run(async () => {
      if (!(await mailAvailable())) {
        Alert.alert(t("Aucune messagerie configurée"), t("Configurez un compte dans l'app Mail, ou utilisez « Partager » pour choisir Gmail, Outlook ou une autre app."));
        return;
      }
      const outcome = await composeMail(attachments, {
        recipients: recipient.trim() ? [recipient.trim()] : [],
        subject: subject.trim() || t("Documents de mon dossier"),
        body: mailBody(attachments, t),
      });
      if (outcome === "sent") {
        Alert.alert(t("E-mail remis à votre messagerie"), t("Votre messagerie se charge de l'envoyer."));
        setSelected(new Set());
      } else if (outcome === "saved") {
        Alert.alert(t("E-mail enregistré dans les brouillons de votre messagerie."));
      }
    });

  const share = () => run(() => (attachments.length === 1 ? shareSingle(attachments[0]!) : shareAsZip(attachments, `${t("Documents")} AeroFolder.zip`)));

  if (records.length === 0) {
    return (
      <Screen title={t("Envoyer des documents")} back={t("Retour")}>
        <EmptyState
          icon={Paperclip}
          title={t("Aucun fichier à envoyer")}
          text={t("Ajoutez d'abord des photos ou des PDF à vos fiches dans l'onglet Dossier. Vous pourrez ensuite les cocher ici.")}
        />
      </Screen>
    );
  }

  return (
    <Screen
      title={t("Envoyer des documents")}
      subtitle={
        WEB
          ? t("Cochez les documents à envoyer, puis choisissez Mail, Gmail, WhatsApp ou une autre app dans le menu de partage.")
          : t("Cochez les documents à envoyer. Ils sont joints à un e-mail écrit depuis votre propre messagerie.")
      }
      back={t("Retour")}>

      {shown.map((r) => {
        const ids = r.files.map((f) => f.id);
        const all = ids.every((id) => chosen.has(id));
        return (
          <View key={r.id} style={styles.group}>
            <Pressable onPress={() => toggle(ids, !all)} accessibilityRole="checkbox" accessibilityState={{ checked: all }} style={styles.groupHead}>
              {all ? <CheckSquare size={20} color={colors.action} /> : <Square size={20} color={colors.inkMuted} />}
              <View style={styles.flex}>
                <AppText variant="label" numberOfLines={2}>
                  {r.title}
                </AppText>
                <AppText variant="small">{rubric[r.table]}</AppText>
              </View>
              {r.archived ? <Badge label={t("Archivé")} tone="idle" /> : null}
            </Pressable>
            <Card style={styles.files}>
              {r.files.map((f, i) => {
                const on = chosen.has(f.id);
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => toggle([f.id], !on)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    style={[styles.file, i < r.files.length - 1 && styles.divider]}>
                    {on ? <CheckSquare size={20} color={colors.action} /> : <Square size={20} color={colors.mist300} />}
                    <AppText style={styles.flex} numberOfLines={1}>
                      {f.name}
                    </AppText>
                    <AppText variant="small">{fmt.bytes(f.size_bytes)}</AppText>
                  </Pressable>
                );
              })}
            </Card>
          </View>
        );
      })}

      {records.some((r) => r.archived) ? (
        <Button variant="secondary" icon={Archive} label={showArchived ? t("Masquer les fiches archivées") : t("Afficher les fiches archivées")} onPress={() => setShowArchived((s) => !s)} />
      ) : null}

      <SectionTitle>{t("Envoi")}</SectionTitle>
      <Card style={styles.sendCard}>
        <AppText variant="label">
          {attachments.length === 0 ? t("Aucun fichier sélectionné") : `${fmt.plural(attachments.length, "fichier", "fichiers")} · ${fmt.bytes(size)}`}
        </AppText>
        {size > MAIL_WARN_BYTES ? (
          <Notice tone="warn">{t("Plus de 18 Mo : beaucoup de messageries refusent un e-mail aussi lourd. Envoyez en plusieurs fois ou utilisez « Partager ».")}</Notice>
        ) : null}
        {WEB ? null : (
          <>
            <TextInput
              value={recipient}
              onChangeText={setRecipient}
              placeholder={t("Destinataire (facultatif)")}
              placeholderTextColor={colors.inkMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={t("Destinataire (facultatif)")}
              style={styles.input}
            />
            <TextInput
              value={subject}
              onChangeText={setSubject}
              placeholder={t("Documents de mon dossier")}
              placeholderTextColor={colors.inkMuted}
              accessibilityLabel={t("Objet")}
              style={styles.input}
            />
          </>
        )}
        {busy ? (
          <ActivityIndicator color={colors.action} />
        ) : (
          <View style={styles.actions}>
            {WEB ? null : (
              <Button label={t("Écrire l'e-mail")} icon={Mail} onPress={attachments.length > 0 ? mail : undefined} variant={attachments.length > 0 ? "primary" : "secondary"} />
            )}
            <Button
              label={attachments.length > 1 ? t("Partager en ZIP") : t("Partager")}
              variant={WEB && attachments.length > 0 ? "primary" : "secondary"}
              icon={Paperclip}
              onPress={attachments.length > 0 ? share : undefined}
            />
          </View>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: spacing.sm },
  groupHead: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.xs },
  files: { paddingVertical: spacing.xs },
  file: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.mist200 },
  sendCard: { gap: spacing.md },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.mist300,
    borderRadius: radius.control,
    paddingHorizontal: spacing.md,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.mist50,
  },
  actions: { gap: spacing.sm },
});
