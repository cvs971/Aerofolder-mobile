/**
 * Version web : renvoie tel quel le fichier calendrier préparé dans la page, avec le type « text/calendar ».
 * Safari sur iPhone propose alors « Ajouter au calendrier ». Rien n'est enregistré : la réponse est faite
 * à partir de la requête, puis oubliée.
 */

const MAX_BYTES = 200_000;

export async function POST(request: Request): Promise<Response> {
  // Formulaire envoyé par la page (encodage par défaut des formulaires HTML).
  const form = new URLSearchParams(await request.text().catch(() => ""));
  const ics = form.get("ics");
  const name = (form.get("nom") ?? "AeroFolder").replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 60) || "AeroFolder";
  if (typeof ics !== "string" || !ics.startsWith("BEGIN:VCALENDAR") || ics.length > MAX_BYTES) {
    return new Response("Fichier calendrier invalide.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      // « fichier » : demandé par l'app de l'écran d'accueil, qui ne sait pas afficher le calendrier en ligne.
      "Content-Disposition": `${form.get("fichier") === "1" ? "attachment" : "inline"}; filename="${encodeURIComponent(name)}.ics"; filename*=UTF-8''${encodeURIComponent(name)}.ics`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
