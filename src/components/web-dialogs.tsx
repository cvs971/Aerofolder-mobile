/**
 * Sur le téléphone, les alertes et l'aperçu des fichiers sont natifs : rien à afficher ici.
 * La version web (web-dialogs.web.tsx) dessine ses propres boîtes de dialogue et sa visionneuse.
 */
export function WebDialogs() {
  return null;
}

export function showFile(_bytes: Uint8Array, _name: string, _mime: string): void {}

export async function shareOrDownload(_bytes: Uint8Array, _name: string, _mime: string): Promise<void> {}
