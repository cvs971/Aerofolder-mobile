import type { AttentionItem } from "@/lib/db/repo";
import { useFormat, useT } from "@/lib/i18n/locale";

import { Badge, ListItem } from "./dossier";
import { recordHref } from "./rubrics";
import { Card } from "./ui";

/** Éléments à traiter (comme la version web) : statut d'échéance, ou « Justificatif manquant ». */
export function AttentionList({ items }: { items: AttentionItem[] }) {
  const t = useT();
  const fmt = useFormat();
  return (
    <Card>
      {items.map((a, i) => (
        <ListItem
          key={a.key}
          href={recordHref(a.parentType, a.id)}
          title={a.title}
          subtitle={[t(a.detail), a.status?.days !== undefined && a.status?.days !== null ? fmt.days(a.status.days) : null].filter(Boolean).join(" · ")}
          badge={a.status ? <Badge label={t(a.status.label)} tone={a.status.tone} /> : <Badge label={t(a.label ?? "")} tone="idle" />}
          last={i === items.length - 1}
        />
      ))}
    </Card>
  );
}
