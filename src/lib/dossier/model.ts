import type {
  CertificateKind,
  ExperienceCategory,
  FileMime,
  LicenceCategory,
  MaterialKind,
  OtherDocumentCategory,
  ParentType,
  QualificationKind,
} from "./constants";

/** Fiches du dossier, telles qu'enregistrées sur le téléphone. Dates au format « AAAA-MM-JJ ». */

type Meta = { id: string; created_at: string; updated_at: string };

export type Licence = Meta & {
  licence_number: string;
  authority: string;
  categories: LicenceCategory[];
  limitations: string | null;
  issued_on: string | null;
  expires_on: string | null;
  notes: string | null;
  archived_at: string | null;
};

/** Carte APRS : approbation pour remise en service, délivrée par l'organisme de maintenance (Part-145). */
export type AprsCard = Meta & {
  card_number: string;
  organisation: string;
  categories: LicenceCategory[];
  /** Portée : types d'aéronefs ou de moteurs couverts. */
  scope: string | null;
  issued_on: string | null;
  expires_on: string | null;
  notes: string | null;
  archived_at: string | null;
};

export type Qualification = Meta & {
  kind: QualificationKind;
  designation: string;
  manufacturer: string | null;
  categories: LicenceCategory[];
  obtained_on: string | null;
  expires_on: string | null;
  /** Périodicité de recyclage propre à la qualification (facultative). */
  recurrence_months: number | null;
  notes: string | null;
  archived_at: string | null;
};

/**
 * Certificat de formation. Comme dans la version web, un recyclage de qualification EST un certificat,
 * rattaché à une qualification (`qualification_id`) au lieu de familles (`family_ids` vide).
 */
export type Certificate = Meta & {
  title: string;
  provider: string | null;
  kind: CertificateKind;
  trained_on: string;
  expires_on: string | null;
  certificate_number: string | null;
  level_label: string | null;
  notes: string | null;
  family_ids: string[];
  qualification_id: string | null;
  archived_at: string | null;
  archive_reason: "manual" | "replaced" | null;
};

/** Matériel (aéronef, moteur, hélice, APU, équipement) : l'expérience se range par matériel. */
export type Material = Meta & {
  kind: MaterialKind;
  kind_label: string | null;
  designation: string;
  manufacturer: string | null;
  variant: string | null;
  notes: string | null;
  archived_at: string | null;
};

/** Justificatif d'expérience sur un matériel. */
export type ExperienceRecord = Meta & {
  material_id: string;
  categories: ExperienceCategory[];
  title: string;
  employer: string | null;
  started_on: string | null;
  ended_on: string | null;
  notes: string | null;
  archived_at: string | null;
};

export type OtherDocument = Meta & {
  title: string;
  category: OtherDocumentCategory;
  issuer: string | null;
  issued_on: string | null;
  expires_on: string | null;
  notes: string | null;
  archived_at: string | null;
};

export type StoredFile = {
  id: string;
  parent_type: ParentType;
  parent_id: string;
  name: string;
  mime: FileMime;
  size_bytes: number;
  /** Nom du fichier dans le dossier privé de l'app (jamais un chemin absolu : il change entre installations). */
  stored_name: string;
  added_at: string;
  /** Renseigné quand le fichier (d'une fiche archivée) n'est plus que dans le dossier cloud, à ce chemin. */
  cloud_path?: string | null;
};

/** Données saisies, sans les champs gérés par l'app. */
export type Input<T extends Meta> = Omit<T, keyof Meta | "archived_at" | "archive_reason">;
