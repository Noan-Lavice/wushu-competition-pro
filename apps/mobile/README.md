# Application mobile (phase 5)

**Pas encore développée.** Ce dossier est réservé à l'application React Native /
Expo des juges, arbitres, secrétaires de table et responsables de pesée.

Prévu en phase 5 :

* appairage par QR code affiché par le serveur ;
* jeton d'appareil conservé dans SecureStore ;
* file d'attente locale SQLite : aucune saisie perdue en cas de coupure
  Wi-Fi, aucun doublon au renvoi (identifiant d'événement unique) ;
* écrans de saisie Sanda et Taolu, uniquement pour l'aire et le rôle attribués.

Déjà prêt côté serveur (phase 1) : connexion `client: "device"` avec jeton
Bearer, table `devices`, révocation d'un appareil qui coupe ses sessions et
sa connexion temps réel, synchronisation d'horloge `time:sync`.

Point à trancher : la distribution iOS exige TestFlight ou l'App Store (donc
Internet au moment de l'installation). Voir
[docs/architecture/risques-techniques.md](../../docs/architecture/risques-techniques.md).
