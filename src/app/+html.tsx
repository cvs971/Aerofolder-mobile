import { ScrollViewStyleReset, useServerDocumentContext } from "expo-router/html";
import type { PropsWithChildren } from "react";

/**
 * Page HTML de la version web. Les balises « apple-… » et le manifeste permettent d'ajouter AeroFolder
 * à l'écran d'accueil de l'iPhone (Safari → Partager → Sur l'écran d'accueil) : l'app s'ouvre alors
 * en plein écran, avec son icône. Ce fichier ne sert pas à l'app iPhone/Android.
 */
/**
 * Politique de sécurité du contenu : la page ne peut charger que ses propres scripts (plus le court script
 * d'hydratation d'Expo, autorisé par son empreinte) et ne peut échanger qu'avec Google Drive et OneDrive.
 * Une faille ou une dépendance piégée ne pourrait donc pas envoyer le dossier ou les jetons ailleurs.
 * Ajouter ici toute nouvelle adresse appelée par l'app.
 */
const CSP = [
  "default-src 'self'",
  // sha256 de « globalThis.__EXPO_ROUTER_HYDRATE__=true; » ; « wasm-unsafe-eval » : moteur SQLite (sql.js).
  "script-src 'self' 'sha256-67fhrP0+BkBqmgGGXTtgiVO/9EQs3QruYNU/7fnRkI8=' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  // Aperçu des PDF du dossier (adresse blob: créée dans la page).
  "frame-src 'self' blob:",
  "worker-src 'self' blob:",
  [
    "connect-src 'self' data: blob:",
    "https://www.googleapis.com https://oauth2.googleapis.com https://accounts.google.com",
    "https://login.microsoftonline.com https://graph.microsoft.com https://api.onedrive.com",
    // Envois et téléchargements OneDrive : serveurs de fichiers de Microsoft.
    "https://*.sharepoint.com https://*.1drv.com https://*.livefilestore.com",
  ].join(" "),
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");

export default function Root({ children }: PropsWithChildren) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return (
    <html lang="fr" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="Content-Security-Policy" content={CSP} />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#011c43" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="AeroFolder" />
        <meta name="format-detection" content="telephone=no" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: "body{background-color:#eef2f8;-webkit-tap-highlight-color:transparent;overscroll-behavior:none}" }} />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
