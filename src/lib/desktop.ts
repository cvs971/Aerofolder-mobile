/**
 * Programme Windows (dossier desktop/) : la même version web, ouverte dans une fenêtre Electron qui
 * ajoute ces quelques services. Absent dans Safari et dans l'app iPhone : `desktop()` renvoie null.
 */
export type DesktopBridge = {
  platform: string;
  /** Connexion Google par le navigateur du PC ; le jeton de renouvellement reste chiffré sur le PC. */
  google: {
    /** Le programme a ses identifiants Google : la connexion à Google Drive est possible. */
    ready: boolean;
    login(): Promise<boolean>;
    token(): Promise<string | null>;
    logout(): Promise<void>;
  };
  /** Ouvre un fichier calendrier (.ics) avec l'agenda du PC (Outlook, Calendrier…). */
  openCalendar(ics: string, name: string): Promise<void>;
};

export function desktop(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { aerofolderDesktop?: DesktopBridge }).aerofolderDesktop ?? null;
}
