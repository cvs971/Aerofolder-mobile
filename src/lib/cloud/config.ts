/**
 * Identifiants publics d'AeroFolder chez Google et Microsoft (version web, copie dans le cloud).
 * Ce ne sont pas des secrets : ils disent seulement à Google et Microsoft quelle app demande l'accès.
 * Vide = service pas encore déclaré : le bouton correspondant n'apparaît pas.
 */
export const GOOGLE_CLIENT_ID: string = "8916113216-rhrj5j1cdoied067kej0q5cgt0e14si8.apps.googleusercontent.com";
export const MICROSOFT_CLIENT_ID: string = "";

/** Page de retour après la connexion, déclarée telle quelle chez Google et Microsoft. */
export const OAUTH_REDIRECT_PATH = "/connexion-cloud";
