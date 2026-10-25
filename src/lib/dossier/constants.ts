import { mark } from "@/lib/i18n/translate";

/** Listes de choix du dossier (mêmes clés que la version web). Les libellés sont traduits à l'affichage. */

export const LICENCE_CATEGORIES = ["A", "B1.1", "B1.2", "B1.3", "B1.4", "B2", "B2L", "B3", "C"] as const;
export type LicenceCategory = (typeof LICENCE_CATEGORIES)[number];

export const QUALIFICATION_KINDS = { aircraft: mark("Aéronef"), engine: mark("Moteur"), other: mark("Autre") } as const;
export type QualificationKind = keyof typeof QUALIFICATION_KINDS;

export const MATERIAL_KINDS = {
  aircraft: mark("Aéronef"),
  engine: mark("Moteur"),
  propeller: mark("Hélice"),
  apu: "APU",
  equipment: mark("Équipement"),
  other: mark("Autre"),
} as const;
export type MaterialKind = keyof typeof MATERIAL_KINDS;

export const MATERIAL_GROUP_LABELS: Record<MaterialKind, string> = {
  aircraft: mark("Aéronefs"),
  engine: mark("Moteurs"),
  propeller: mark("Hélices"),
  apu: "APU",
  equipment: mark("Équipements"),
  other: mark("Autres matériels"),
};

export const QUALIFICATION_GROUP_LABELS: Record<QualificationKind, string> = { aircraft: mark("Aéronefs"), engine: mark("Moteurs"), other: mark("Autres") };

/** Type affiché d'un matériel : le libellé saisi pour « Autre », sinon le libellé du type. */
export function materialKindLabel(m: { kind: MaterialKind; kind_label?: string | null }, t: (text: string) => string): string {
  return m.kind === "other" && m.kind_label ? m.kind_label : t(MATERIAL_KINDS[m.kind]);
}

export const EXPERIENCE_CATEGORIES = { B1: "B1", B2: "B2", C: "C", other: mark("Autre") } as const;
export type ExperienceCategory = keyof typeof EXPERIENCE_CATEGORIES;

export const OTHER_DOCUMENT_CATEGORIES = {
  cv: "CV",
  diploma: mark("Diplôme"),
  attestation: mark("Attestation"),
  recommendation: mark("Lettre de recommandation"),
  identity: mark("Pièce d'identité"),
  other: mark("Autre justificatif"),
} as const;
export type OtherDocumentCategory = keyof typeof OTHER_DOCUMENT_CATEGORIES;

export const CERTIFICATE_KINDS = { initial: mark("Formation initiale"), recurrent: mark("Recyclage") } as const;
export type CertificateKind = keyof typeof CERTIFICATE_KINDS;

/** Fiches auxquelles un fichier peut être rattaché. */
export const PARENT_TYPES = ["licence", "aprs", "qualification", "certificate", "experience", "other_document"] as const;
export type ParentType = (typeof PARENT_TYPES)[number];

export const FILE_TYPES = { "application/pdf": "PDF", "image/jpeg": "JPEG", "image/png": "PNG", "image/heic": "HEIC" } as const;
export type FileMime = keyof typeof FILE_TYPES;

/** Limites : un fichier de 15 Mo au plus, 20 fichiers par fiche. */
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_FILES_PER_RECORD = 20;

export const TEXT_LIMITS = { short: 120, title: 160, number: 80, notes: 2000 } as const;
