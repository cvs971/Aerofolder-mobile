# AeroFolder mobile

Application iPhone et Android : dossier de formations des techniciens aéronautiques, sans compte ni serveur.
Les données restent sur le téléphone ; l'utilisateur les sauvegarde lui-même dans son cloud (iCloud Drive,
Google Drive, OneDrive) via le menu de partage du téléphone.

## Fonctions

- **Dossier** : licence, qualifications, formations et recyclages (familles de référence EASA, échéance proposée,
  archivage du recyclage précédent), expérience par matériel, autres documents ; fichiers par photo, galerie ou PDF.
- **Rappels** : notifications locales avant chaque échéance (délais et heure au choix).
- **Envoi** : fichiers cochés joints à un e-mail de la messagerie du téléphone, ou partagés en ZIP.
- **Sauvegarde** : ZIP lisible (dossiers par rubrique, récapitulatif PDF) et restaurable, entièrement revalidé.

## Version web (iPhone sans App Store)

En ligne : **https://aerofolder.expo.app**. Sur l'iPhone, l'ouvrir dans Safari puis Partager → « Sur l'écran
d'accueil » : l'app s'ouvre en plein écran avec son icône, sans compte Apple ni réinstallation.

Les fichiers `*.web.ts(x)` remplacent ceux du téléphone dans le navigateur :

- base SQLite dans la page (sql.js, `public/sql-wasm.wasm`), enregistrée dans IndexedDB avec les fichiers joints
  (`src/lib/db/open.web.ts`, `src/lib/files/store.web.ts`) ; réglages dans le localStorage (`src/lib/kv.web.ts`) ;
- rappels par le Calendrier de l'iPhone (fichier .ics, `src/lib/alerts/ics.ts`, renvoyé par `src/app/api/calendrier+api.ts`
  sans rien enregistrer) : pas de notification sans serveur dans un navigateur ;
- envoi et sauvegarde par le menu de partage ; pas de copie automatique vers un dossier cloud ;
- boîtes de dialogue et visionneuse dessinées dans la page (`src/components/web-dialogs.web.tsx`).
- synchronisation entre appareils par Google Drive (droit `drive.file`) ou OneDrive (dossier de l'app), directement
  depuis le navigateur : `Synchronisation (ne pas modifier)/dossier.json` + `fichiers/`, fusion fiche par fiche à
  partir de l'état commun de la dernière synchronisation (`src/lib/cloud/merge.ts`, `sync.web.ts`) ; puis copie
  lisible rangée par rubrique et sauvegarde complète (ZIP). Identifiants publics dans `src/lib/cloud/config.ts` ;
- verrouillage par code (PBKDF2) et Face ID (clé d'accès WebAuthn) : `src/lib/lock.web.ts`.

Données uniquement dans Safari sur ce téléphone : supprimer l'icône de l'écran d'accueil les efface.
Après une mise à jour de sql.js, recopier `node_modules/sql.js/dist/sql-wasm.wasm` dans `public/`.

Mettre en ligne une nouvelle version :

```bash
npx expo export --platform web
npx eas-cli@latest deploy --prod
```

## Programme Windows (`desktop/`)

La même version web, construite en une seule page et ouverte dans une fenêtre Electron (`desktop/main.js`) :
pages servies sur `http://localhost:47615` (adresse fixe : les données y sont liées), connexion Google par le
navigateur du PC (client OAuth « Application de bureau », code + PKCE, jeton de renouvellement chiffré par
Windows), rappels ouverts dans l'agenda du PC. Pont exposé à la page : `src/lib/desktop.ts`.

```bash
cd desktop
npm install                  # puis, si npm bloque le téléchargement d'Electron : npm approve-scripts electron && node node_modules/electron/install.js
copy google-desktop.example.json google-desktop.json   # identifiants du client « Application de bureau » (hors Git)
npm run web                  # construit la version web dans desktop/web
npm start                    # essai
npm run dist                 # installateur : desktop/dist/AeroFolder-Installation-<version>.exe
```

Pas de mise à jour automatique : installer la nouvelle version par-dessus l'ancienne (le dossier est gardé).
L'installateur n'est pas signé : Windows SmartScreen demande « Informations complémentaires › Exécuter quand même ».

## Lancer l'app sur un iPhone

1. Installer **Expo Go** depuis l'App Store.
2. Dans ce dossier : `npx expo start --clear` (ou `--tunnel` si le téléphone n'est pas sur le même Wi-Fi que le PC).
3. Scanner le QR code avec l'appareil photo de l'iPhone.

Si Metro manque de mémoire sur ce PC : `npx expo export --max-workers 1 --platform ios` pour vérifier la compilation.

## Publication

Voir `docs/publication.md` (comptes, compilation EAS, soumission), `docs/fiche-store.md` et `docs/confidentialite.md`.

## Vérifications

```bash
npm run typecheck
npm test
npx eslint .
npx expo-doctor
```
