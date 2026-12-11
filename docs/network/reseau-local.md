# Réseau local de la compétition

Le logiciel fonctionne **uniquement sur le réseau local** de la salle. Aucun
appareil n'a besoin d'Internet pendant la compétition.

## Schéma recommandé

```
  [ Routeur Wi-Fi dédié à l'organisation ]  ← pas relié à Internet, ou relié sans importance
        │ Ethernet (recommandé)          ((( Wi-Fi 5 GHz, mot de passe WPA2/WPA3 )))
        │                                     │            │             │
  [ PC organisateur ]                    tablettes    téléphones     écrans publics
   serveur : port 4000                   (gestion)    (juges)        (navigateur)
```

## Les 5 vérifications avant l'ouverture des portes

Elles sont rappelées dans l'interface : menu **Serveur et réseau**.

1. **Adresse IP fixe du PC organisateur.** Réservez son adresse dans le
   routeur (réservation DHCP) ou fixez-la dans Windows. Sinon l'adresse peut
   changer pendant l'événement et tous les appareils perdent le serveur.
2. **Pare-feu Windows** : le port TCP **4000** doit être autorisé en entrée,
   sur le profil **Privé** (voir l'installation, étape 6), et le réseau de la
   salle doit être déclaré « Réseau privé ».
3. **Isolation des clients Wi-Fi désactivée.** Options appelées « isolation
   AP », « client isolation », « réseau invité » : elles empêchent les
   appareils de joindre le PC. Utilisez le réseau principal du routeur.
4. **Même réseau pour tous.** Les téléphones ne doivent pas basculer sur la
   4G/5G : désactivez les données mobiles ou l'option « basculer
   automatiquement vers les données mobiles ».
5. **Test depuis un téléphone** : ouvrez `http://<IP du PC>:4000/api/system/health`.
   La réponse doit contenir `"status":"ok"`.

## Adresses utiles

| Adresse | Usage |
|---|---|
| `http://<IP>:4000/` | Interface de gestion |
| `http://<IP>:4000/api/system/health` | Test de bon fonctionnement (public) |
| `http://<IP>:4000/api/system/time` | Heure du serveur (public) |
| `ws://<IP>:4000/realtime` | Temps réel (Socket.IO), utilisé automatiquement par l'interface |

Le menu **Serveur et réseau** liste toutes les adresses IP du PC (Wi-Fi,
Ethernet) : utilisez celle du réseau de la salle.

## Sécurité du réseau

* Le serveur est en **HTTP** en phase 1. Utilisez un Wi-Fi **protégé par mot
  de passe** et **réservé à l'organisation** ; ne connectez pas le public à ce
  réseau. Le HTTPS local est prévu en phase 7.
* Les sessions expirent après 8 h d'inactivité et 24 h au total ; un compte
  ou un appareil peut être coupé immédiatement depuis l'interface.
* Le serveur limite les tentatives de connexion par adresse IP et verrouille
  un compte après 5 échecs.

## Sauvegarde manuelle

L'outil de sauvegarde intégré arrive en phase 7. En attendant, depuis
PowerShell (adapter le chemin à votre version de PostgreSQL) :

```powershell
& "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U wcp -h localhost `
  -F c -f "D:\sauvegardes\wushu_$(Get-Date -Format yyyyMMdd_HHmm).dump" wushu_competition
```

Restauration (arrêtez d'abord le serveur ; le contenu actuel de la base est **remplacé**) :

```powershell
& "C:\Program Files\PostgreSQL\16\bin\pg_restore.exe" -U wcp -h localhost `
  -d wushu_competition --clean --if-exists "D:\sauvegardes\wushu_AAAAMMJJ_HHMM.dump"
```

Copiez les sauvegardes sur un support externe (clé USB) pendant l'événement.
Procédure vérifiée sous Linux avec PostgreSQL 16 (sauvegarde puis
restauration, y compris par-dessus une base existante).
