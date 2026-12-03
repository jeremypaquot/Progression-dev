# Strava dans Progression-dev

L’évolution est préparée dans le dépôt de développement. Elle ne modifie pas le site de production. La connexion réelle nécessite la configuration ci-dessous : ni le code dans GitHub, ni l’aperçu avec des données de démonstration n’activent à eux seuls Strava.

## Ce que voit l’utilisateur

Dans **Paramètres → Strava**, connecter son compte, puis autoriser la lecture de ses activités. La connexion est liée au compte E-Volution et reste disponible sur ses appareils ; les accès temporaires sont renouvelés automatiquement. Strava peut demander une nouvelle autorisation après révocation ou changement de permissions. Le bouton **Déconnecter Strava** révoque l’accès et supprime les identifiants enregistrés.

Juste avant le récapitulatif : les huit dernières séances sur quatre semaines, regroupées par jour, avec le sport et sa durée ; le total et le nombre de séances pour chacune des quatre semaines, dont la semaine en cours. Les totaux utilisent toutes les séances de la période, pas seulement les huit affichées. Les semaines commencent le lundi ; la date locale enregistrée par Strava détermine le jour de la séance. La durée correspond à la durée totale Strava, pauses comprises (elapsed_time). Les semaines sans séance affichent zéro uniquement après une synchronisation réussie.

Les séances sont relues à l’ouverture de l’application, au retour sur le tableau de bord après cinq minutes ou avec **Actualiser**. Une suppression ou modification dans Strava est prise en compte à la prochaine actualisation. Aucune séance n’est enregistrée dans le navigateur ou dans la base E-Volution. Les identifiants de connexion restent sur le serveur, dans deux tables protégées et inaccessibles aux comptes utilisateurs.

## Activation unique par le propriétaire

1. Prévoir une adresse HTTPS pour la version **dev**. Ce dépôt privé n’a pas actuellement de site GitHub Pages configuré : la copie du code n’a pas créé d’adresse web de développement. Ne pas utiliser l’adresse du site de production comme adresse de retour.
2. Ouvrir https://www.strava.com/settings/api avec son compte Strava et enregistrer une application nommée **E-Volution Dev**. Renseigner l’adresse du site dev dans Website et **xhqanzrgbdlonqbaefar.supabase.co** dans Authorization Callback Domain si le projet Supabase existant est utilisé. Le domaine de retour est celui du projet Supabase où sera déployée la fonction.
3. Appliquer la migration **supabase/migrations/20261203120000_strava.sql** au projet Supabase ciblé. Elle crée uniquement les tables strava_connections et strava_oauth_states ; les tables existantes ne sont pas modifiées. Ne jamais donner les droits de lecture de ces nouvelles tables aux rôles anon ou authenticated et ne pas les ajouter à un export public.
4. Dans les secrets des Edge Functions Supabase, enregistrer **STRAVA_CLIENT_ID**, **STRAVA_CLIENT_SECRET** (valeurs de l’application Strava) et **STRAVA_APP_URL** (adresse HTTPS complète de l’application dev, avec son chemin et son slash final). Ne pas mettre le Client Secret dans GitHub, static/config.js, un fichier partagé ou le chat. Le serveur utilise aussi SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY et SUPABASE_ANON_KEY, fournis par Supabase ; sa clé de service ne doit jamais être exposée au navigateur.
5. Déployer uniquement la nouvelle fonction :

~~~sh
supabase functions deploy strava-dev --project-ref xhqanzrgbdlonqbaefar --no-verify-jwt
~~~

Le rappel OAuth est une requête publique GET. Chaque requête POST vérifie explicitement la session E-Volution auprès de Supabase Auth ; le rappel GET exige un état aléatoire valable dix minutes, enregistré sous forme de hash, lié à l’utilisateur et utilisable une seule fois. La fonction de sauvegarde existante conserve sa vérification JWT.

6. Dans la version dev, se connecter à E-Volution puis à Strava. Garder cochée l’autorisation de lecture des activités privées pour inclure aussi les séances visibles uniquement par soi. Le Client Secret n’est jamais demandé aux utilisateurs de l’application.
7. Vérifier avec de vraies données : deux séances le même jour (course et musculation), une séance du dimanche puis du lundi, le total dans Strava, le rechargement, un autre appareil et la déconnexion. Les tests automatisés utilisent des réponses simulées et ne remplacent pas cette validation réelle après activation.

Si Strava limite le nombre de comptes connectables à cette application, demander l’extension de capacité auprès de Strava avant de la proposer à d’autres utilisateurs.

## Vérification

~~~sh
node --test tests/*.test.cjs
~~~

Tests : limites lundi/dimanche, changement d’année et d’heure, plusieurs sports par jour, doublons, pagination, semaines vides, renouvellement des accès, révocation, erreurs réseau et limites Strava, état OAuth, permissions, isolation des utilisateurs et réponse tardive après changement de compte. Les tests de sauvegarde et de PWA existants sont conservés.

Documentation de référence :
- https://developers.strava.com/docs/authentication/
- https://developers.strava.com/docs/reference/#api-Activities-getLoggedInAthleteActivities
- https://developers.strava.com/guidelines/
