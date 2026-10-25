# Publier AeroFolder mobile

État : l'app est prête à être compilée par EAS (service de compilation d'Expo, dans le cloud : pas besoin de Mac).
Les étapes ci-dessous demandent **tes** comptes : elles ne peuvent pas être faites à ta place.

## Préparation App Store (vérifiée le 2026-10-24)

Fait dans l'app :
- Icône 1024 × 1024 sans transparence, écran de lancement, nom « AeroFolder », textes d'autorisation FR/EN
  (appareil photo, photos), micro bloqué.
- iPhone uniquement (`supportsTablet: false`) : la mise en page n'est pas prévue pour l'iPad.
- Manifeste de confidentialité (`ios.privacyManifests`) : aucune donnée collectée, aucun suivi, raisons des API
  sensibles déclarées (UserDefaults, horodatage des fichiers, démarrage du système, espace disque).
- Chiffrement : `ITSAppUsesNonExemptEncryption: false`. Protection des fichiers : `NSFileProtectionCompleteUnlessOpen`.
- Notifications locales seulement : pas d'autorisation push (`enableRemoteNotifications: false`).
- Pas de compte, donc pas d'obligation de suppression de compte ; page Confidentialité dans l'app.
- Aucun appel réseau, aucune publicité, aucun outil de mesure.

Reste à faire (de ton côté) :
1. **Compte Apple Developer actif** (99 $/an) : la dernière tentative indiquait « no team associated ».
2. **Identifiant définitif** de l'app (aujourd'hui `com.aerofolder.mobile`, provisoire).
3. **Politique de confidentialité en ligne** (texte prêt : `docs/confidentialite.md`) et son adresse dans App Store Connect.
4. **Captures d'écran** iPhone 6,9 pouces (1320 × 2868) — avec un dossier d'exemple, sans données personnelles.
5. **Prix** (gratuit ou payant), catégorie (Productivité ou Éducation), classification d'âge (4+).
6. **Test complet sur un iPhone** avec la version `preview` ou `production` avant l'envoi : Apple refuse une app
   qui plante ou dont une fonction ne marche pas (règle 2.1).

## 0. À décider avant la première compilation

- **Identifiant de l'app** : `com.aerofolder.mobile` (dans `app.json`, `ios.bundleIdentifier` et `android.package`).
  Il ne peut plus changer une fois l'app publiée. Si tu possèdes un nom de domaine (ex. `aerofolder.fr`),
  préfère l'identifiant inversé correspondant (`fr.aerofolder.app`).
- **Gratuit ou payant** : un achat unique se règle directement dans App Store Connect et la Play Console.
  Un abonnement demande un développement supplémentaire (achats intégrés).
- **Adresse de la politique de confidentialité** : les deux stores exigent une page web publique.
  Le texte est prêt dans `docs/confidentialite.md` ; il suffit de le mettre en ligne (site, page Notion publique…).

## 1. Comptes

| Compte | Coût | Lien |
|---|---|---|
| Expo (EAS) | gratuit pour démarrer | https://expo.dev/signup |
| Apple Developer Program | 99 $ / an | https://developer.apple.com/programs/enroll/ |
| Google Play Console | 25 $ une fois | https://play.google.com/console/signup |

Apple et Google vérifient l'identité (comptez quelques jours). Un compte « organisation » demande un numéro D-U-N-S.

## 2. Première compilation de test (iPhone)

Dans `C:\Projets\aerofolder-mobile` :

```
npx eas-cli@latest login
npx eas-cli@latest build:configure
npx eas-cli@latest build --profile preview --platform ios
```

EAS demande de se connecter au compte Apple et crée lui-même les certificats.
Pour installer la version de test sur ton iPhone, il faut d'abord l'enregistrer : `npx eas-cli@latest device:create`.

Cette compilation contient tout ce qu'Expo Go ne peut pas montrer : l'icône et le nom AeroFolder, les textes
d'autorisation en français et en anglais, les notifications sous le nom de l'app.

## 3. Publication

```
npx eas-cli@latest build --profile production --platform all
npx eas-cli@latest submit --platform ios
npx eas-cli@latest submit --platform android
```

Puis compléter les fiches dans App Store Connect et la Play Console avec les textes de `docs/fiche-store.md`
(captures d'écran : iPhone 6,9 pouces et 6,5 pouces, téléphone Android).

### Questionnaires de confidentialité

- **App Store, « App Privacy »** : *Data Not Collected* (aucune donnée collectée).
- **Google Play, « Sécurité des données »** : aucune donnée collectée ni partagée ; l'app ne demande pas de compte.
- **Chiffrement (Apple)** : déjà déclaré dans `app.json` (`ITSAppUsesNonExemptEncryption: false`).

## 4. Mises à jour

Changer `version` dans `app.json` (ex. `1.1.0`) ; les numéros de compilation s'incrémentent automatiquement
(`eas.json`, profil `production`). Les sauvegardes ZIP restent lisibles par les versions suivantes
(format versionné, vérifié à la restauration).
