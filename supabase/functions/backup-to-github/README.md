# Sauvegarde privée vers GitHub

Cette fonction est appelée uniquement depuis le bouton administrateur. Elle vérifie l’identifiant de l’administrateur côté serveur, lit l’ensemble des comptes, profils et mesures avec la clé de service Supabase, puis crée un instantané JSON dans le dépôt privé `Progression-Svg`.

## Secrets requis dans Supabase

Ne placez jamais ces valeurs dans `static/config.js` ou dans Git.

```bash
supabase secrets set BACKUP_ADMIN_USER_ID=46e0ea28-dd26-4903-9b4d-2fce19145292
supabase secrets set BACKUP_GITHUB_REPOSITORY=jeremypaquot/Progression-Svg
supabase secrets set GITHUB_BACKUP_TOKEN=...
```

`GITHUB_BACKUP_TOKEN` doit être un jeton GitHub à droits minimaux : accès uniquement au dépôt privé `Progression-Svg`, permission **Contents: Read and write**. Il ne doit pas avoir accès aux autres dépôts.

Déployez ensuite la fonction :

```bash
supabase functions deploy backup-to-github
```

Les secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY` sont fournis par l’environnement Edge Functions Supabase. Ne les ajoutez pas manuellement au dépôt.

Chaque clic crée un nouveau fichier dans `backups/`, sans écraser les instantanés précédents. Le dépôt contient des données personnelles : gardez-le privé et limitez strictement ses collaborateurs.
