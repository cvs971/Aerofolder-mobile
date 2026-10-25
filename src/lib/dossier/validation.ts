import { z } from "zod";

import { mark } from "@/lib/i18n/translate";

import {
  CERTIFICATE_KINDS,
  EXPERIENCE_CATEGORIES,
  LICENCE_CATEGORIES,
  MATERIAL_KINDS,
  OTHER_DOCUMENT_CATEGORIES,
  QUALIFICATION_KINDS,
  TEXT_LIMITS,
} from "./constants";
import { isIsoDate } from "./dates";
import type { AprsCard, Certificate, ExperienceRecord, Input, Licence, Material, OtherDocument, Qualification } from "./model";

/**
 * Validation des formulaires. Les messages sont des clés françaises, traduites à l'affichage.
 * Les champs facultatifs vides deviennent null ; les textes sont nettoyés de leurs espaces.
 */

const REQUIRED = mark("Ce champ est obligatoire.");
const TOO_LONG = mark("Texte trop long.");
const BAD_DATE = mark("Date invalide.");

const required = (max: number) => z.string({ error: REQUIRED }).trim().min(1, REQUIRED).max(max, TOO_LONG);

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, TOO_LONG)
    .nullish()
    .transform((v) => (v ? v : null));

const optionalDate = z
  .string()
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || isIsoDate(v), BAD_DATE);

const requiredDate = z.string({ error: REQUIRED }).min(1, REQUIRED).refine(isIsoDate, BAD_DATE);

/** Périodicité en mois, facultative : texte saisi (« 24 ») ou nombre (sauvegarde). */
const months = z
  .union([z.number().int(), z.literal(""), z.string().regex(/^\d+$/, mark("Nombre de mois invalide."))])
  .nullish()
  .transform((v) => (v === "" || v === null || v === undefined ? null : Number(v)))
  .refine((v) => v === null || (v >= 1 && v <= 240), mark("Entre 1 et 240 mois."));

const keys = <T extends Record<string, unknown>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

const notBefore = (a: string | null, b: string | null) => !a || !b || b >= a;

export const licenceSchema = z
  .object({
    licence_number: required(60),
    authority: required(TEXT_LIMITS.short),
    categories: z.array(z.enum(LICENCE_CATEGORIES)).default([]),
    limitations: optional(TEXT_LIMITS.notes),
    issued_on: optionalDate,
    expires_on: optionalDate,
    notes: optional(TEXT_LIMITS.notes),
  })
  .refine((v) => notBefore(v.issued_on, v.expires_on), {
    path: ["expires_on"],
    message: mark("L'échéance doit suivre la date de délivrance."),
  }) satisfies z.ZodType<Input<Licence>, unknown>;

export const qualificationSchema = z
  .object({
    kind: z.enum(keys(QUALIFICATION_KINDS), { error: REQUIRED }),
    designation: required(TEXT_LIMITS.short),
    manufacturer: optional(TEXT_LIMITS.short),
    categories: z.array(z.enum(LICENCE_CATEGORIES)).default([]),
    obtained_on: optionalDate,
    expires_on: optionalDate,
    recurrence_months: months,
    notes: optional(TEXT_LIMITS.notes),
  })
  .refine((v) => notBefore(v.obtained_on, v.expires_on), {
    path: ["expires_on"],
    message: mark("L'échéance doit suivre la date d'obtention."),
  }) satisfies z.ZodType<Input<Qualification>, unknown>;

export const certificateSchema = z
  .object({
    family_ids: z.array(z.string().min(1)).min(1, mark("Choisissez au moins une famille.")),
    qualification_id: z.null().default(null),
    kind: z.enum(keys(CERTIFICATE_KINDS), { error: REQUIRED }),
    title: required(TEXT_LIMITS.title),
    provider: optional(TEXT_LIMITS.title),
    trained_on: requiredDate,
    expires_on: optionalDate,
    certificate_number: optional(TEXT_LIMITS.number),
    level_label: optional(60),
    notes: optional(TEXT_LIMITS.notes),
  })
  .refine((v) => notBefore(v.trained_on, v.expires_on), {
    path: ["expires_on"],
    message: mark("L'échéance doit suivre la date de formation."),
  }) satisfies z.ZodType<Input<Certificate>, unknown>;

/** Recyclage d'une qualification : un certificat rattaché à la qualification, sans famille. */
export const qualificationTrainingSchema = z
  .object({
    qualification_id: z.string().min(1),
    family_ids: z.array(z.string()).max(0).default([]),
    kind: z.literal("recurrent").default("recurrent"),
    title: required(TEXT_LIMITS.title),
    provider: optional(TEXT_LIMITS.title),
    trained_on: requiredDate,
    expires_on: optionalDate,
    certificate_number: optional(TEXT_LIMITS.number),
    level_label: z.null().default(null),
    notes: optional(TEXT_LIMITS.notes),
  })
  .refine((v) => notBefore(v.trained_on, v.expires_on), {
    path: ["expires_on"],
    message: mark("L'échéance doit suivre la date de formation."),
  }) satisfies z.ZodType<Input<Certificate>, unknown>;

export const materialSchema = z
  .object({
    kind: z.enum(keys(MATERIAL_KINDS), { error: REQUIRED }),
    kind_label: optional(60),
    designation: required(TEXT_LIMITS.short),
    manufacturer: optional(TEXT_LIMITS.short),
    variant: optional(TEXT_LIMITS.short),
    notes: optional(TEXT_LIMITS.notes),
  })
  .refine((v) => v.kind !== "other" || v.kind_label !== null, {
    path: ["kind_label"],
    message: mark("Précisez le type de matériel."),
  })
  .transform((v) => ({ ...v, kind_label: v.kind === "other" ? v.kind_label : null })) satisfies z.ZodType<Input<Material>, unknown>;

export const experienceRecordSchema = z
  .object({
    material_id: z.string({ error: mark("Choisissez un matériel.") }).min(1, mark("Choisissez un matériel.")),
    categories: z.array(z.enum(keys(EXPERIENCE_CATEGORIES))).min(1, mark("Choisissez au moins une catégorie.")),
    title: required(TEXT_LIMITS.title),
    employer: optional(TEXT_LIMITS.title),
    started_on: optionalDate,
    ended_on: optionalDate,
    notes: optional(TEXT_LIMITS.notes),
  })
  .refine((v) => notBefore(v.started_on, v.ended_on), {
    path: ["ended_on"],
    message: mark("La fin doit suivre le début."),
  }) satisfies z.ZodType<Input<ExperienceRecord>, unknown>;

export const aprsCardSchema = z
  .object({
    card_number: required(60),
    organisation: required(TEXT_LIMITS.title),
    categories: z.array(z.enum(LICENCE_CATEGORIES)).default([]),
    scope: optional(TEXT_LIMITS.notes),
    issued_on: optionalDate,
    expires_on: optionalDate,
    notes: optional(TEXT_LIMITS.notes),
  })
  .refine((v) => notBefore(v.issued_on, v.expires_on), {
    path: ["expires_on"],
    message: mark("L'échéance doit suivre la date de délivrance."),
  }) satisfies z.ZodType<Input<AprsCard>, unknown>;

export const otherDocumentSchema = z
  .object({
    title: required(TEXT_LIMITS.title),
    category: z.enum(keys(OTHER_DOCUMENT_CATEGORIES), { error: REQUIRED }),
    issuer: optional(TEXT_LIMITS.title),
    issued_on: optionalDate,
    expires_on: optionalDate,
    notes: optional(TEXT_LIMITS.notes),
  })
  .refine((v) => notBefore(v.issued_on, v.expires_on), {
    path: ["expires_on"],
    message: mark("L'échéance doit suivre la date de délivrance."),
  }) satisfies z.ZodType<Input<OtherDocument>, unknown>;

export const customFamilySchema = z.object({
  name: required(80),
  recurrence_months: months,
});

export type FieldErrors = Record<string, string>;

export type Validated<T> = { ok: true; data: T } | { ok: false; errors: FieldErrors };

/** Première erreur de chaque champ, en clé française (traduite à l'affichage). */
export function validate<S extends z.ZodType>(schema: S, values: unknown): Validated<z.output<S>> {
  const result = schema.safeParse(values);
  if (result.success) return { ok: true, data: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const field = String(issue.path[0] ?? "_");
    if (!(field in errors)) errors[field] = issue.message;
  }
  return { ok: false, errors };
}
