# Problèmes de réseau

Commencez toujours par la page **Serveur et réseau** (ou le raccourci **État
du serveur et adresses** sur le PC serveur) : elle montre les adresses, le
pare-feu et la catégorie des réseaux. L'absence d'Internet n'est jamais en
cause.

## Un appareil n'arrive pas à joindre le serveur

Vérifiez dans cet ordre :

1. **Le serveur tourne-t-il ?** Sur le PC serveur, ouvrez
   `http://localhost:4000`. Sinon : raccourci **Démarrer Wushu Competition Pro**.
2. **Même réseau ?** L'appareil doit être sur le même Wi-Fi (même nom) que
   le PC serveur, pas sur un réseau invité, pas en 4G/5G.
3. **Bonne adresse ?** Celle de la page Serveur et réseau, avec le port
   (`:4000` ou `:4443`). L'adresse a pu changer si le PC a redémarré :
   réservez-la dans le routeur.
4. **Pare-feu.** Sur la page Serveur et réseau, encadré Pare-feu :
   * « Règle absente » : relancez l'installateur ;
   * « Réseau classé Public » : Paramètres Windows > Réseau et Internet > le
     réseau > **Réseau privé** ;
   * un autre pare-feu ou antivirus (Norton, McAfee, Kaspersky…) peut bloquer
     les ports 4000 et 4443 : autorisez-les ou désactivez-le pendant la
     compétition.
5. **Isolation des clients** dans le routeur : désactivez « isolation AP »,
   « client isolation », « réseau invité ».
6. **Test** depuis l'appareil : `http://<IP>:4000/api/system/health` doit
   répondre `"status":"ok"`.

## « Votre connexion n'est pas privée » (HTTPS)

L'appareil ne fait pas encore confiance à l'autorité du serveur. Installez-la
(page `http://<IP>:4000/certificat/`) ou utilisez l'adresse `http://`.
N'acceptez pas l'alerte sans avoir vérifié l'empreinte.

Si l'alerte apparaît sur un appareil où l'autorité était installée :

* le dossier `certificats` du serveur a été effacé : une nouvelle autorité a
  été créée, réinstallez-la ;
* l'adresse du PC vient de changer : le certificat est refait en quelques
  minutes, réessayez ;
* l'horloge de l'appareil est très fausse : corrigez la date et l'heure.

## Coupures fréquentes

* Rapprochez le routeur des aires ou ajoutez un point d'accès ; évitez les
  obstacles métalliques.
* Préférez le Wi-Fi 5 GHz ; changez de canal si beaucoup de réseaux voisins.
* Désactivez l'économiseur de batterie des tablettes.
* Les saisies faites pendant une coupure sont gardées par l'application
  mobile, mais une saisie arrivée après la fin de son round n'est pas
  comptée : prévenez l'arbitre (voir [Android](06-android.md), section 4).

## Les écrans publics affichent « Connexion au serveur perdue »

Le dernier affichage reste visible et l'écran se reconnecte seul. Vérifiez le
Wi-Fi du téléviseur. « Écran en pause » : l'écran a été désactivé dans la
page Écrans publics. « Écran déconnecté » : son lien a été remplacé ou
supprimé, ouvrez le nouveau lien.

## L'heure des tablettes est fausse

Le chronomètre officiel est celui du serveur ; les tablettes affichent un
écart d'horloge dans l'écran **Synchronisation**. Réglez l'heure du PC
serveur et des tablettes sur « automatique » avant la compétition (avec
Internet), ou à la main à la même heure.

## Recueillir les informations pour un dépannage

* Journaux du PC serveur : `C:\ProgramData\Wushu Competition Pro\journaux`
  (`serveur.log`, `lanceur.log`, `postgresql.log`).
* Page **Journaux** de l'interface : connexions refusées et actions.
* Écran **Synchronisation** de l'application mobile : file d'attente et test
  réseau.
