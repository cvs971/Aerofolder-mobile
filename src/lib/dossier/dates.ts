const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Date réelle au format « AAAA-MM-JJ » (refuse le 31 février). */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * Ajoute des mois à une date « AAAA-MM-JJ » en ramenant le jour à la fin du mois si besoin
 * (31 janvier + 1 mois = 28 ou 29 février). Même règle que la version web.
 */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  const lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${pad(ny, 4)}-${pad(nm + 1)}-${pad(Math.min(d, lastDay))}`;
}

/** Date locale d'un sélecteur natif vers « AAAA-MM-JJ » (sans décalage de fuseau). */
export function toIso(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** « AAAA-MM-JJ » vers une date locale à midi (évite tout changement de jour au passage de l'heure d'été). */
export function fromIso(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 12);
}
