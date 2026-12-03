# Progression

Application personnelle ultra-simple pour suivre son poids et son tour de ventre.

Ouvrez `index.html` dans un navigateur. Rien à installer : les profils et mesures sont synchronisés avec Supabase après connexion. Les anciennes mesures locales peuvent être importées dans le compte.

## Sauvegardes administrateur

Dans **Paramètres → Sauvegarde complète**, le compte administrateur peut télécharger un JSON de tous les profils et mesures ou utiliser le bouton juste en dessous, **Sauvegarder le JSON sur GitHub**.

Le bouton GitHub lance directement la sauvegarde avec la session E-Volution déjà connectée. Aucun formulaire GitHub, aucun jeton à saisir dans l’application, y compris après un rechargement ou sur un autre appareil.

L’envoi est effectué par la fonction Supabase `github-backup`, qui vérifie la session auprès de Supabase Auth et l’identité du compte administrateur. Elle appelle ensuite `create_manual_backup` avec la session de cet administrateur. Aucune clé de service Supabase n’est utilisée. Les identifiants GitHub restent dans les secrets du serveur, jamais dans le navigateur, le dépôt ou le JSON.

Chaque envoi crée un nouveau fichier `sauvegardes/e-volution-sauvegarde-<date>-<identifiant>.json`, sans remplacer les précédents. Le format est identique au téléchargement manuel : `version`, `created_at`, `profiles`, `measurements`. Le serveur refuse l’envoi si le dépôt de destination n’est pas privé. La taille maximale de l’envoi direct est de 20 Mio.

Si GitHub refuse l’envoi, un message explique l’erreur ; le téléchargement manuel reste disponible. Après une coupure réseau ou un délai dépassé, vérifiez le dépôt avant de réessayer : GitHub peut avoir reçu le fichier sans que la confirmation soit arrivée.

## Configuration du serveur (une seule fois)

1. Dans les secrets Edge Functions du projet Supabase `xhqanzrgbdlonqbaefar`, enregistrer `GITHUB_BACKUP_TOKEN` avec un jeton limité au dépôt `jeremypaquot/Porgression-svg`, permission **Contents: Read and write**. La valeur se saisit directement dans Supabase et ne doit pas être partagée dans le chat ou le code.
2. Déployer `supabase/functions/github-backup/index.ts` sous le nom `github-backup`, avec la vérification JWT activée (`supabase/config.toml`). Le code est autonome et peut être collé dans l’éditeur Supabase. Via CLI : `supabase functions deploy github-backup --project-ref xhqanzrgbdlonqbaefar`.
3. Vérifier depuis le compte administrateur qu’un clic crée un fichier dans le dépôt privé. La configuration ne sera plus demandée dans l’application. Renouveler le secret serveur si le jeton expire ou est révoqué.

Tests locaux : `node --test tests/*.test.cjs`.

## Installation sur iPhone et Android

La prod est une PWA : <https://jeremypaquot.github.io/Progression/>. L’icône reprend le logo E-Volution, avec une version adaptée aux masques Android et une icône Apple de 180 pixels.

- **iPhone / iPad** : ouvrir dans Safari, choisir **Partager → Sur l’écran d’accueil → Ajouter**. Si Safari propose **Ouvrir comme app web**, laisser cette option activée.
- **Android** : ouvrir dans Chrome, utiliser **Installer E-Volution** lorsque le bouton est proposé, ou le menu **Installer l’application / Ajouter à l’écran d’accueil**.
- **Ordinateur** : utiliser l’option d’installation de Chrome ou Edge lorsqu’elle est disponible.

L’application installée utilise le même compte et les mêmes données synchronisées. Internet reste nécessaire pour la connexion, la consultation des mesures et les sauvegardes. Sans connexion, une page explique comment réessayer ; aucune mesure ni réponse d’API n’est mise en cache par le service worker. Seuls cette page et les icônes publiques sont conservées. Les mises à jour ne forcent pas de rechargement pendant une saisie ; fermer puis rouvrir l’application permet l’activation d’une nouvelle version du service worker.

## Suivi sportif (développement)

Saisie des séances, kilomètres de course et de vélo par période et en cumul, graphiques hebdomadaires et mensuels, répartition des sports, moyennes et bilan hebdomadaire personnalisé. Voir [le guide du suivi sportif](docs/SPORTS.md). La connexion automatique Strava est abandonnée ; le premier import d’historique utilise le fichier fourni par l’utilisateur.
