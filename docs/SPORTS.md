# Suivi sportif (Progression-dev)

## Saisie

Dans Saisie, un formulaire distinct des mensurations enregistre une séance avec sa date, son sport, ses heures et minutes. Sports : musculation, course à pied, vélo, natation et autre sport (libellé facultatif). La distance en kilomètres est facultative et disponible pour la course et le vélo. Plusieurs séances peuvent être enregistrées le même jour. Les vingt dernières apparaissent dans l’historique ; Afficher plus permet de remonter dans le temps. Les séances sont modifiables et supprimables après confirmation.

## Bilan

Le bloc du tableau de bord se trouve immédiatement avant le récapitulatif. Il affiche les huit dernières séances, le temps de la semaine (lundi à dimanche), du mois civil, le cumul de tout l’historique et une moyenne sur les quatre semaines affichées. Les semaines sans séance et la semaine en cours sont incluses dans cette moyenne. Le détail mensuel porte sur les six derniers mois. Toutes les lignes de l’historique sont chargées par pages de mille pour que les totaux ne soient pas tronqués par la limite REST.

Le bilan personnalisé décrit le temps, les séances, les jours actifs et les sports de la semaine. La comparaison porte sur les mêmes jours écoulés de la semaine précédente. Il s’agit d’un bilan descriptif des saisies, pas d’une recommandation médicale ou d’une analyse générée par un service externe. Les semaines sans données ne sont affichées comme vides qu’après un chargement réussi.

## Premier import Strava

Les activités sont importées uniquement pour le compte désigné par l’utilisateur, en conservant leur identifiant Strava dans strava_activity_id. La contrainte unique (user_id, strava_activity_id) empêche un doublon lors d’une nouvelle importation. Les marches et randonnées sont exclues conformément au choix de l’utilisateur. Les activités Entraînement de cet export sont classées en musculation, conformément à la confirmation de l’utilisateur. Les durées importées conservent la précision du temps écoulé ; l’interface les affiche arrondies à la minute. Modifier uniquement la distance ou le sport préserve cette précision. Les distances détaillées de l’export sont converties de mètres en kilomètres.

L’archive et ses données personnelles ne sont pas enregistrées dans GitHub. Les connexions automatiques Strava sont retirées de l’interface et aucun appel à strava-dev n’est fait par le site actif.

## Stockage et droits

La table sport_sessions est protégée par RLS : chaque compte ne peut lire, créer, modifier et supprimer que ses propres séances. Le site de production n’utilise pas cette table. Les migrations sont appliquées au projet Supabase existant et conservées dans le dépôt dev. Les anciennes sauvegardes des profils et mensurations ne sont pas étendues par cette évolution.

## Validation

Lancer node --test tests/*.test.cjs. Les scénarios couvrent durées, distances, limites de semaines et mois, changements d’année, doublons et moyenne incluant les zéros. Les droits de la base ont été vérifiés avec des écritures temporaires annulées dans une transaction. La saisie et la modification ont été vérifiées dans un aperçu avec des données de démonstration ; la version publiée utilise Supabase.
