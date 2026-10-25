# Installer AeroFolder sur son iPhone, gratuitement (sans Mac ni compte Apple Developer)

Principe : GitHub compile l'app sur un Mac dans le cloud (fichier `.ipa` non signé), puis Sideloadly,
sur Windows, la signe avec un identifiant Apple gratuit et l'installe sur l'iPhone.

Limite : avec un identifiant Apple gratuit, **l'app doit être réinstallée tous les 7 jours**
(les données restent sur le téléphone tant qu'on ne supprime pas l'app). Au plus 3 apps installées ainsi.

## 1. Mettre le projet sur GitHub (une fois)

1. Créer un compte gratuit sur https://github.com et un dépôt **privé** vide (ex. `aerofolder-mobile`).
2. Dans `C:\Projets\aerofolder-mobile` :

   ```
   git add -A
   git commit -m "Première version"
   git branch -M main
   git remote add origin https://github.com/<ton-identifiant>/aerofolder-mobile.git
   git push -u origin main
   ```

Dépôt privé : le forfait gratuit donne environ 200 minutes de Mac par mois, soit 8 à 10 compilations.

## 2. Compiler le fichier .ipa

1. Sur GitHub, onglet **Actions** › **iOS (IPA non signée)** › **Run workflow**.
2. Attendre la fin (15 à 25 min), ouvrir l'exécution et télécharger **AeroFolder-ipa** (un .zip).
3. Le décompresser : on obtient `AeroFolder.ipa`.

## 3. Installer sur l'iPhone avec Sideloadly

1. Installer **iTunes** et **iCloud** depuis le site d'Apple (pas les versions du Microsoft Store),
   puis **Sideloadly** : https://sideloadly.io
2. Brancher l'iPhone en USB, le déverrouiller et accepter « Faire confiance à cet ordinateur ».
3. Dans Sideloadly : glisser `AeroFolder.ipa`, saisir l'identifiant Apple (un identifiant secondaire est conseillé),
   cliquer **Start**.
4. Sur l'iPhone :
   - Réglages › Confidentialité et sécurité › **Mode développeur** : activer, puis redémarrer.
   - Réglages › Général › **VPN et gestion de l'appareil** : faire confiance au profil de ton identifiant Apple.

## Tous les 7 jours

Relancer l'installation dans Sideloadly avec le même fichier et le même identifiant : l'app est mise à jour
sans perdre les données. Sideloadly peut aussi le faire automatiquement en Wi-Fi si le PC reste allumé
(option « Auto refresh »).

**Avant toute réinstallation après suppression de l'app, faire une sauvegarde** (Compte › Sauvegarde) :
supprimer l'app efface ses données.
