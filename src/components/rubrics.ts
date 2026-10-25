import type { Href } from "expo-router";
import { BadgeCheck, FileText, GraduationCap, IdCard, ShieldCheck, Wrench, type LucideIcon } from "lucide-react-native";

import { read } from "@/lib/db";
import type { TableName } from "@/lib/db/repo";
import type { ParentType } from "@/lib/dossier/constants";
import { mark } from "@/lib/i18n/translate";
import type { Rubric } from "@/theme";

export type RubricInfo = {
  id: Rubric;
  label: string;
  description: string;
  icon: LucideIcon;
  href: Href;
  table: TableName;
  parentType: ParentType;
};

/** Rubriques du dossier, dans l'ordre de la version web. */
export const RUBRICS: RubricInfo[] = [
  { id: "licence", label: mark("Licence"), description: mark("Licence Part-66 et ses catégories"), icon: IdCard, href: "/dossier/licences", table: "licences", parentType: "licence" },
  {
    id: "aprs",
    label: mark("Carte APRS"),
    description: mark("Approbation pour remise en service"),
    icon: BadgeCheck,
    href: "/dossier/aprs",
    table: "aprs_cards",
    parentType: "aprs",
  },
  {
    id: "qualification",
    label: mark("Qualifications"),
    description: mark("Qualifications type et leurs échéances"),
    icon: ShieldCheck,
    href: "/dossier/qualifications",
    table: "qualifications",
    parentType: "qualification",
  },
  {
    id: "formation",
    label: mark("Formations"),
    description: mark("Certificats de formation et recyclages"),
    icon: GraduationCap,
    href: "/dossier/formations",
    table: "certificates",
    parentType: "certificate",
  },
  { id: "experience", label: mark("Expérience"), description: mark("Expérience par matériel"), icon: Wrench, href: "/dossier/experience", table: "materials", parentType: "experience" },
  {
    id: "autre",
    label: mark("Autres documents"),
    description: mark("Pièces d'identité, diplômes, attestations"),
    icon: FileText,
    href: "/dossier/autres",
    table: "other_documents",
    parentType: "other_document",
  },
];

/**
 * Adresse de la fiche où l'on suit un élément : un justificatif s'ouvre sur son matériel, un recyclage
 * de qualification sur sa qualification. Élément introuvable : la rubrique.
 */
export function recordHref(parentType: ParentType, id: string): Href {
  switch (parentType) {
    case "licence":
      return { pathname: "/dossier/licences/[id]", params: { id } };
    case "aprs":
      return { pathname: "/dossier/aprs/[id]", params: { id } };
    case "qualification":
      return { pathname: "/dossier/qualifications/[id]", params: { id } };
    case "certificate": {
      const c = read((r) => r.get("certificates", id));
      if (c?.qualification_id) return { pathname: "/dossier/qualifications/[id]", params: { id: c.qualification_id } };
      return { pathname: "/dossier/formations/[id]", params: { id } };
    }
    case "experience": {
      const rec = read((r) => r.get("experience_records", id));
      return rec ? { pathname: "/dossier/experience/materiel/[id]", params: { id: rec.material_id } } : "/dossier/experience";
    }
    case "other_document":
      return { pathname: "/dossier/autres/[id]", params: { id } };
  }
}
