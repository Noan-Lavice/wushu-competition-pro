# Réseau Wi-Fi de la salle

Le logiciel fonctionne **uniquement sur le réseau local**. Aucun appareil n'a
besoin d'Internet pendant la compétition.

## Schéma conseillé

```
  [ Routeur Wi-Fi réservé à l'organisation ]   (relié à Internet ou non : sans importance)
        │ câble Ethernet (conseillé)       ((( Wi-Fi 5 GHz, mot de passe WPA2 / WPA3 )))
        │                                       │            │              │
  [ PC serveur ]                           tablettes     téléphones    téléviseurs
   http://<IP>:4000                        (gestion)     (juges)       (écrans publics)
   https://<IP>:4443
```

* Un routeur **dédié à l'organisation**, protégé par mot de passe. Ne donnez
  pas ce réseau au public.
* Le PC serveur relié **par câble** au routeur : plus stable que le Wi-Fi.
* Wi-Fi en **5 GHz** de préférence (moins encombré que le 2,4 GHz dans une
  salle pleine de téléphones).

## Les vérifications avant l'ouverture des portes

1. **Adresse fixe du PC serveur.** Dans le routeur, réservez son adresse IP
   (réservation DHCP). Sinon l'adresse peut changer et les appareils perdent
   le serveur. Le certificat HTTPS suit un changement d'adresse en quelques
   minutes, mais les liens et QR codes déjà distribués ne suivent pas.
2. **Réseau classé « Privé » dans Windows.** Paramètres > Réseau et Internet >
   Wi-Fi (ou Ethernet) > le réseau de la salle > **Réseau privé**. La règle du
   pare-feu ajoutée par l'installateur ne couvre pas les réseaux « Public »
   (sauf option cochée à l'installation).
3. **Isolation des clients désactivée** dans le routeur (« isolation AP »,
   « client isolation », « réseau invité ») : elle empêche les appareils de se
   joindre entre eux.
4. **Données mobiles coupées** sur les tablettes et téléphones des officiels
   (ou l'option « basculer automatiquement vers les données mobiles ») : ils
   doivent rester sur le Wi-Fi de la salle.
5. **Test depuis un téléphone** : ouvrez `http://<IP du PC>:4000/api/system/health`.
   La réponse doit contenir `"status":"ok"`.

La page **Serveur et réseau** de l'interface et le raccourci **État du
serveur et adresses** affichent les adresses du PC, l'état de la règle du
pare-feu et la catégorie de chaque réseau.

## HTTP ou HTTPS ?

Le serveur répond aux deux adresses :

| Adresse | Usage |
|---|---|
| `http://<IP>:4000` | Fonctionne partout sans préparation. Les échanges ne sont pas chiffrés : un appareil malveillant connecté au même Wi-Fi pourrait les lire. |
| `https://<IP>:4443` | Échanges chiffrés. Chaque appareil doit d'abord faire confiance à l'**autorité** de ce serveur (une fois). |

Le certificat HTTPS est créé par le serveur lui-même : une **autorité de
certification propre à cette installation** (valable 10 ans) signe le
certificat du serveur (renouvelé automatiquement, et refait quand l'adresse
IP ou le nom du PC change). Aucun navigateur ne l'accepte d'office : sans
installation de l'autorité, il affiche « Votre connexion n'est pas privée ».

**Recommandation** : avec un Wi-Fi réservé à l'organisation et protégé par un
mot de passe, HTTP suffit pour les écrans publics. Utilisez HTTPS pour les
postes de gestion et les tablettes où l'on saisit des mots de passe, si
vous avez le temps d'installer l'autorité sur chaque appareil.

## Installer l'autorité sur les appareils

Sur chaque appareil, ouvrez `http://<IP du PC>:4000/certificat/` (QR code
sur la page **Serveur et réseau**). La page :

* affiche l'**empreinte SHA-256** de l'autorité, à comparer avec celle de la
  page Serveur et réseau du PC serveur ;
* propose le fichier à télécharger et la procédure pour **Android**,
  **iPhone / iPad**, **Windows**, **Mac** ;
* rappelle que les **téléviseurs** ne permettent généralement pas d'ajouter
  une autorité : utilisez l'adresse `http://` pour les écrans publics.

Sur le PC serveur lui-même, `http://localhost:4000` est sûr (rien ne passe
par le réseau) : rien à installer.

L'autorité est gardée dans `C:\ProgramData\Wushu Competition Pro\certificats`.
Elle survit aux mises à jour et aux réinstallations. Si ce dossier est
effacé, une nouvelle autorité est créée : il faut la réinstaller sur tous les
appareils.

## Adresses utiles

| Adresse | Usage |
|---|---|
| `/` | Interface de gestion (connexion) |
| `/certificat/` | Installation de l'autorité HTTPS (public) |
| `/ecran/` | Écrans publics (avec le lien de l'écran) |
| `/api/system/health` | Test de bon fonctionnement (public) |

En cas de difficulté, voir [Problèmes de réseau](17-problemes-reseau.md).
