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
