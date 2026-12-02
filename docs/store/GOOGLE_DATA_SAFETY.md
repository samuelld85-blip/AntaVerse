# Préparation — Data Safety (Google Play Console)

Dernière vérification des exigences stores : 2026-10-20 ; fournisseur de
l’assistant Sport et rétention revus le 2026-12-02. Basé sur le même
audit que `docs/store/APPLE_PRIVACY_DECLARATION.md` — les deux déclarations
et `/legal/confidentialite` doivent rester cohérentes.

Rappel cible : AntaVerse est utilisée comme PWA installée. Cette déclaration
n'a d'objet que si une build native est soumise à Google Play, et doit
décrire le comportement **de la build soumise**.

## Deux cas selon la build

### Cas A — build sans configuration Supabase

Le client Supabase ne s'initialise jamais. **L'application ne collecte ni ne
partage aucune donnée utilisateur.** Répondre "Non" à la question générale.
Suppression de données : bouton "Effacer mes données locales" sur
`/legal/confidentialite`. Pas de compte.

### Cas B — build avec configuration Supabase (app web de production)

Les jeux et le carnet Sport **sans compte** ne collectent rien. Un
utilisateur qui **crée un compte Sport** transmet des données à Supabase
(sous-traitant). Détail : `docs/compliance/DATA_INVENTORY.md` § "Compte
Sport cloud".

- **L'application collecte-t-elle ou partage-t-elle des données ?** Oui
  (collecte), pour les utilisateurs disposant d'un compte Sport. Pas de
  partage à des fins publicitaires ou d'analyse.
- **Chiffrement en transit ?** Oui — HTTPS/TLS pour toutes les requêtes
  Supabase et OAuth.
- **Moyen de demander la suppression ?** Oui — `/sport/compte` supprime le
  compte et, en cascade, sauvegardes, révisions, séances, amitiés, likes,
  commentaires et abonnements push. Le bouton local efface la copie
  appareil.
- **Compte utilisateur ?** Oui, pour le module Sport uniquement, optionnel.

| Catégorie Google Play | Collectée ? | Partagée ? | Optionnelle ? | Finalité |
| --- | --- | --- | --- | --- |
| Informations personnelles — Adresse e-mail | Oui (compte e-mail) | Non | Oui (le compte est optionnel) | Gestion du compte, connexion, récupération |
| Informations personnelles — Noms d'utilisateur | Oui (pseudo) | Non | Oui | Identification auprès des amis ; liste des joueurs connectés |
| Informations personnelles — ID utilisateur | Oui (UUID de compte) | Non | Oui | Fonctionnement du compte et du partage |
| Santé et fitness | Oui (carnet Sport synchronisé) | Oui, au fournisseur IA lors des demandes contextuelles | Oui | Sauvegarde/restauration ; préparation, relecture et progression assistées ; partage social |
| Messages — Autres messages en jeu | Oui (commentaires d'amis sur les séances) | Non | Oui | Fonctionnalité sociale demandée par l'utilisateur |
| Autre contenu fourni par l'utilisateur | Oui (texte saisi pour l’assistant) | Oui, à Anthropic | Oui | Préparer ou importer une séance, relire l’historique et observer la progression |
| Contacts | Non | — | — | Aucun accès au carnet d'adresses |
| Localisation | Non | — | — | — |
| Informations financières | Non | — | — | — |
| Photos et vidéos / Fichiers audio | Non | — | — | — |
| Activité dans l'application | Non | — | — | Aucun analytics |
| Informations sur l'app et les performances | Non | — | — | Aucun SDK de diagnostic |
| Identifiants de l'appareil | Non | — | — | Aucun identifiant d'appareil publicitaire. L'abonnement Web Push est un jeton technique par appareil, non un identifiant de suivi |

Dans une build qui inclut l’assistant Sport, un clic sur Préparer, Relire ou
Progression envoie à Supabase puis à Anthropic toutes
les séances terminées du compte, toutes leurs séries terminées, les statistiques
calculées et, pour l’import, le texte saisi puis envoyé une fois. Les noms,
e-mails, pseudos, commentaires, photos et données d’amis sont exclus du contexte.
Les compteurs de quota (UUID et nombres, sans contenu) restent chez Supabase.

Anthropic supprime par défaut les entrées et sorties de son API dans les
30 jours (contenu signalé : jusqu’à 2 ans ; scores de classification : jusqu’à
7 ans) et aucun accord de rétention nulle n’est en place : ne pas déclarer ces
données comme traitées de façon éphémère ni affirmer qu’elles ne sont pas
conservées. Détail : `docs/compliance/THIRD_PARTY_SERVICES.md` § Anthropic.

Toutes les collectes "Oui" ont pour finalité **le fonctionnement de
l'application** (fonctionnalité de compte et fonctionnalités sociales) ;
aucune n'est destinée à la publicité, au marketing, ou à l'analyse d'usage.

## Cohérence à vérifier avant soumission

Ces réponses doivent correspondre exactement à
`docs/store/APPLE_PRIVACY_DECLARATION.md` et à `/legal/confidentialite`.
Toute divergence signale qu'un des trois documents n'a pas été mis à jour
après un changement de code.

L'intégration Capacitor Android n'ajoute ni analytics ni SDK : elle embarque
l'export statique. Les permissions `INTERNET` et `POST_NOTIFICATIONS`
servent respectivement à la WebView (et, en cas B, aux requêtes Supabase) et
au chronomètre local. `push.ts` n'active pas le Web Push dans la coquille
native.

## Ce qui déclenche une réévaluation obligatoire

Identique à `docs/store/APPLE_PRIVACY_DECLARATION.md` : nouveau champ
synchronisé, extension du social, push natif (FCM), analytics, publicité,
paiement, SDK natif, ou changement de la build de production quant à la
présence de la configuration Supabase.
