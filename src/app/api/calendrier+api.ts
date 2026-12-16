/**
 * Version web : renvoie tel quel le fichier calendrier préparé dans la page, avec le type « text/calendar ».
 * Safari sur iPhone propose alors « Ajouter au calendrier ». Rien n'est enregistré : la réponse est faite
 * à partir de la requête, puis oubliée.
 */

const MAX_BYTES = 200_000;

/**
 * Page relais ouverte dans Safari par l'app de l'écran d'accueil (adresse « x-safari-https ») : le fichier
 * calendrier est après le « # » de l'adresse, jamais envoyé au serveur avec elle. La page l'efface de
 * l'adresse puis le reposte aussitôt ci-dessous, et Safari propose « Tout ajouter ».
 */
export function GET(): Response {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const script = `
const p = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, "", location.pathname);
const ics = p.get("ics");
if (ics && ics.startsWith("BEGIN:VCALENDAR")) {
  const f = document.createElement("form");
  f.method = "POST";
  f.action = "/api/calendrier";
  for (const [k, v] of [["ics", ics], ["nom", p.get("nom") || "AeroFolder"]]) {
    const i = document.createElement("input");
    i.type = "hidden"; i.name = k; i.value = v; f.appendChild(i);
  }
  document.body.appendChild(f);
  f.submit();
} else {
  document.getElementById("msg").textContent = "Aucune échéance reçue. Revenez à AeroFolder et réessayez.";
}`;
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>AeroFolder – Calendrier</title>
<style>body{font-family:-apple-system,system-ui,sans-serif;background:#eef2f8;color:#011c43;margin:0;padding:32px 20px;text-align:center}</style>
</head><body><p id="msg">Ouverture du calendrier… Touchez « Tout ajouter », puis revenez à AeroFolder.</p>
<script nonce="${nonce}">${script}</script></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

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
