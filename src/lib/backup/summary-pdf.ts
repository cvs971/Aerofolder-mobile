import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import type { TFunction } from "@/lib/i18n/translate";
import type { SummaryItem, SummarySection } from "./summary";

/**
 * Récapitulatif PDF de la sauvegarde (A4) : en-tête AeroFolder, une section par rubrique,
 * pour chaque élément ses dates, son statut et le dossier de ses fichiers dans le ZIP.
 * Génération pure (aucun accès réseau) : testée dans tests/export-format.test.ts.
 */

const A4 = { w: 595.28, h: 841.89 };
const M = 40; // marge latérale
const HEADER_H = 84;
const FOOTER_H = 44;

const C = {
  navy: rgb(1 / 255, 28 / 255, 67 / 255),
  ink: rgb(13 / 255, 33 / 255, 69 / 255),
  muted: rgb(74 / 255, 95 / 255, 124 / 255),
  mist: rgb(195 / 255, 207 / 255, 224 / 255),
  line: rgb(223 / 255, 230 / 255, 241 / 255),
  pale: rgb(238 / 255, 244 / 255, 253 / 255),
  orange: rgb(1, 122 / 255, 18 / 255),
  red: rgb(220 / 255, 38 / 255, 38 / 255),
  white: rgb(1, 1, 1),
};

export type SummaryPdfInput = { owner: string; generatedOn: string; sections: SummarySection[]; logoPng?: Uint8Array | null };

export async function renderSummaryPdf(input: SummaryPdfInput, t: TFunction): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`AeroFolder · ${t("Récapitulatif du dossier")}`);
  pdf.setAuthor(input.owner);
  pdf.setCreator("AeroFolder");
  pdf.setProducer("AeroFolder");

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = input.logoPng ? await pdf.embedPng(input.logoPng) : null;

  // Les polices standard ne couvrent que le jeu Windows-1252 : tout autre caractère devient « ? ».
  const supported = new Set(regular.getCharacterSet());
  const clean = (s: string) =>
    [...s.normalize("NFC").replace(/[  ]/g, " ")].map((ch) => (supported.has(ch.codePointAt(0)!) ? ch : "?")).join("");

  const wrap = (text: string, font: PDFFont, size: number, width: number): string[] => {
    const out: string[] = [];
    for (const para of clean(text).split("\n")) {
      let line = "";
      for (const word of para.split(" ")) {
        const candidate = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, size) <= width) {
          line = candidate;
          continue;
        }
        if (line) out.push(line);
        // Mot plus long que la ligne (chemin de dossier) : coupé.
        let rest = word;
        while (font.widthOfTextAtSize(rest, size) > width && rest.length > 1) {
          let n = rest.length - 1;
          while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), size) > width) n--;
          out.push(rest.slice(0, n));
          rest = rest.slice(n);
        }
        line = rest;
      }
      out.push(line);
    }
    return out;
  };

  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;

  const newPage = () => {
    page = pdf.addPage([A4.w, A4.h]);
    pages.push(page);
    // En-tête : bandeau marine, logo, titre, filet orange.
    page.drawRectangle({ x: 0, y: A4.h - HEADER_H, width: A4.w, height: HEADER_H, color: C.navy });
    page.drawRectangle({ x: 0, y: A4.h - HEADER_H - 3, width: A4.w, height: 3, color: C.orange });
    if (logo) {
      const h = 24;
      const w = (logo.width / logo.height) * h;
      page.drawImage(logo, { x: M, y: A4.h - HEADER_H / 2 - h / 2, width: w, height: h });
    } else {
      page.drawText("AeroFolder", { x: M, y: A4.h - HEADER_H / 2 - 7, size: 20, font: bold, color: C.white });
    }
    const right = (text: string, size: number, font: PDFFont, color: RGB, dy: number) => {
      const s = clean(text);
      page.drawText(s, { x: A4.w - M - font.widthOfTextAtSize(s, size), y: A4.h - dy, size, font, color });
    };
    right(t("Sauvegarde du dossier"), 12, bold, C.white, 34);
    right(input.owner, 9.5, regular, C.mist, 50);
    right(t("Générée le {date}", { date: input.generatedOn }), 8.5, regular, C.mist, 63);
    y = A4.h - HEADER_H - 3 - 26;
  };

  /** Réserve de la place ; change de page si nécessaire. */
  const ensure = (h: number) => {
    if (y - h < FOOTER_H + 10) newPage();
  };

  newPage();

  // Titre du document.
  page.drawText(clean(t("Récapitulatif du dossier")), { x: M, y, size: 17, font: bold, color: C.ink });
  y -= 16;
  for (const l of wrap(t("Le dossier ZIP contient un dossier par rubrique ; chaque élément ci-dessous indique où se trouvent ses fichiers."), regular, 9, A4.w - 2 * M)) {
    page.drawText(l, { x: M, y, size: 9, font: regular, color: C.muted });
    y -= 12;
  }
  y -= 8;

  const contentW = A4.w - 2 * M;

  const drawItem = (it: SummaryItem) => {
    const titleLines = wrap(it.title, bold, 10.5, contentW - 120);
    const detailLines = it.detail ? wrap(it.detail, regular, 8.5, contentW - 16) : [];
    const meta = [
      it.date && `${t("Date")} : ${it.date}`,
      it.expiry && `${t("Échéance")} : ${it.expiry}`,
      it.provider && `${t("Organisme")} : ${it.provider}`,
      it.number && `${t("Numéro")} : ${it.number}`,
      t(it.fileCount > 1 ? "{n} fichiers" : "{n} fichier", { n: it.fileCount }),
    ]
      .filter(Boolean)
      .join("   ·   ");
    const metaLines = wrap(meta, regular, 8.5, contentW - 16);
    const folderLines = wrap(`${t("Dossier dans l'archive")} : ${it.folder}`, regular, 7.5, contentW - 16);
    const h = 10 + titleLines.length * 13 + detailLines.length * 11 + metaLines.length * 11 + folderLines.length * 10 + 8;
    ensure(h);

    const top = y;
    page.drawRectangle({ x: M, y: top - h, width: contentW, height: h, color: it.archived ? C.white : C.pale, borderColor: C.line, borderWidth: 0.8 });
    // Trait vertical à gauche : rouge pour un élément expiré, gris pour une archive, marine sinon.
    page.drawRectangle({ x: M, y: top - h, width: 3, height: h, color: it.status?.expired ? C.red : it.archived ? C.mist : C.navy });

    let yy = top - 10 - 9;
    for (const l of titleLines) {
      page.drawText(l, { x: M + 10, y: yy, size: 10.5, font: bold, color: C.ink });
      yy -= 13;
    }
    // Statut à droite du titre (« Expiré » en rouge), et mention « Archivé ».
    const badges = [it.status && { text: it.status.label, color: it.status.expired ? C.red : C.muted }, it.archived && { text: t("Archivé"), color: C.muted }].filter(Boolean) as {
      text: string;
      color: RGB;
    }[];
    let bx = M + contentW - 8;
    for (const b of badges.reverse()) {
      const s = clean(b.text);
      const w = bold.widthOfTextAtSize(s, 8.5);
      bx -= w;
      page.drawText(s, { x: bx, y: top - 19, size: 8.5, font: bold, color: b.color });
      bx -= 10;
    }
    for (const l of detailLines) {
      page.drawText(l, { x: M + 10, y: yy, size: 8.5, font: regular, color: C.muted });
      yy -= 11;
    }
    for (const l of metaLines) {
      page.drawText(l, { x: M + 10, y: yy, size: 8.5, font: regular, color: C.ink });
      yy -= 11;
    }
    for (const l of folderLines) {
      page.drawText(l, { x: M + 10, y: yy, size: 7.5, font: regular, color: C.muted });
      yy -= 10;
    }
    y = top - h - 6;
  };

  for (const section of input.sections) {
    ensure(40);
    y -= 6;
    page.drawCircle({ x: M + 3, y: y + 3, size: 2.6, color: C.orange });
    page.drawText(clean(section.title.toUpperCase()), { x: M + 12, y, size: 9, font: bold, color: C.muted });
    const count = clean(`(${section.items.length})`);
    page.drawText(count, { x: M + 16 + bold.widthOfTextAtSize(clean(section.title.toUpperCase()), 9), y, size: 9, font: regular, color: C.muted });
    y -= 14;
    if (section.items.length === 0) {
      page.drawText(clean(t("Aucun élément enregistré")), { x: M, y, size: 9, font: regular, color: C.muted });
      y -= 18;
      continue;
    }
    for (const it of section.items) drawItem(it);
    y -= 4;
  }

  // Pied de page : mention sur les statuts et numéro de page.
  const disclaimer = wrap(t("Les statuts sont calculés à partir des dates que vous saisissez. AeroFolder ne vérifie pas la conformité réglementaire : elle relève de votre organisme."), regular, 7, contentW - 70);
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: FOOTER_H - 6 }, end: { x: A4.w - M, y: FOOTER_H - 6 }, thickness: 0.6, color: C.line });
    disclaimer.forEach((l, k) => p.drawText(l, { x: M, y: FOOTER_H - 17 - k * 9, size: 7, font: regular, color: C.muted }));
    const label = clean(t("Page {n} / {total}", { n: i + 1, total: pages.length }));
    p.drawText(label, { x: A4.w - M - regular.widthOfTextAtSize(label, 8), y: FOOTER_H - 17, size: 8, font: regular, color: C.muted });
  });

  return pdf.save();
}
