# CodeQuest

Socle de la plateforme de défis informatiques.

## Prérequis

- Node.js 22 (version fixée dans `.nvmrc`)
- npm fourni avec Node.js 22

## Installation et commandes

Depuis la racine du dépôt :

```sh
npm install
npm run db:generate --workspace=@codequest/api
npm run dev --workspace @codequest/web
npm run start:dev --workspace @codequest/api
```

Le client Vite est disponible sur `http://localhost:5173`, l’API NestJS sur
`http://localhost:3000` et son contrôle de santé sur `/health`.

```sh
npm run build       # compile les deux workspaces
npm test            # exécute les tests des workspaces
npm run lint        # vérifie le code des workspaces
npm run typecheck   # vérifie les types des deux workspaces
npm run format      # formate les configurations et documents avec Prettier
npm run format:check
```

Le formatage automatique exclut volontairement les sources applicatives, hors
du périmètre de cette phase.

PostgreSQL et Prisma sont les choix d’architecture retenus pour la persistance,
mais aucune base de données n’est requise pour compiler ou tester ce scaffold.
L’hébergement institutionnel reste à valider techniquement.

## Environnement local conteneurisé

Compose démarre par défaut le web, l’API, PostgreSQL et Mailpit. Le service
`migrate` exécute `prisma migrate deploy` avec Prisma CLI après l’état healthy
de PostgreSQL et avant le démarrage de l’API. Les migrations versionnées
existantes sont appliquées telles quelles; aucun schéma n’est généré au
démarrage. Redis et MinIO ne sont pas utilisés par l’authentification; ils sont
disponibles en option dans le profil `auxiliaries`. Les Dockerfiles web/API
sont multi-stage et les conteneurs applicatifs s’exécutent sans privilèges
root. Les ports hôte sont liés à `127.0.0.1`.

```sh
test -f .env || cp .env.example .env
docker compose config
docker compose up --build --wait
docker compose ps -a
docker compose logs migrate
curl -fsS http://localhost:3000/health
curl -i http://localhost:8085/api/v1/auth/email-action
```

Le site est servi par Vite static/nginx sur `http://localhost:8085`; nginx
transmet `/api/` à `api:3000` dans le réseau Compose, en conservant `Host` et
`Origin`. L’API directe est aussi disponible sur
`http://localhost:3000` (healthcheck `/health`), l’inbox Mailpit sur
`http://localhost:8025` et son SMTP sur `mailpit:1025` depuis l’API.
PostgreSQL est publié sur le port `5432`. Redis et MinIO sont disponibles via
le profil optionnel `auxiliaries`.
L’API et son healthcheck sont sur
`http://localhost:3000/health`, la console MinIO sur `http://localhost:9001` et
Mailpit sur `http://localhost:8025`. PostgreSQL, Redis, l’API S3 MinIO et SMTP
écoutent respectivement sur les ports `5432`, `6379`, `9000` et `1025`.
Compose vérifie l’état des conteneurs ; la commande `ps` ci-dessus affiche leur
état de santé. PostgreSQL, Redis, MinIO et Mailpit conservent leurs données dans
des volumes nommés. La dernière commande supprime ces volumes et réinitialise
les données.

Pour démarrer aussi Redis et MinIO, qui ne sont pas requis par ce lot :

```sh
docker compose --profile auxiliaries up --build --wait
```

Leur console MinIO est alors sur `http://localhost:9001`; Redis et l’API S3
MinIO sont publiés sur les ports `6379` et `9000`.

`APP_ORIGIN` et `PUBLIC_API_URL` sont tous deux `http://localhost:8085` afin que
la protection CSRF et les liens d’action d’e-mail utilisent l’origine publique
du proxy, tandis que `DATABASE_URL` utilise le nom DNS interne `postgres`.
L’adresse de vérification reçue dans Mailpit est de la forme
`http://localhost:8085/api/v1/auth/email-action#flow=verify-email&token=...` :
le fragment `#...` reste côté navigateur et n’est pas envoyé au serveur.
Utiliser exactement `localhost` (pas une adresse IP ni un nom personnalisé)
pour l’application. Les cookies `__Host-` sont toujours marqués `Secure`,
`Path=/`, sans attribut `Domain`, et `SameSite=Lax`; les navigateurs traitent
`http://localhost` comme une origine locale sûre et acceptent ces cookies
Secure. Ne pas désactiver l’attribut `Secure` pour le développement local.

Pour créer le compte de test `local@example.test` / `localplayer`, enregistrer
le compte avec un mot de passe de développement (par exemple
`Local-only-test-password-2026!`), puis ouvrir le lien de confirmation dans
Mailpit :

```sh
curl -i http://localhost:8080/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -H 'Origin: http://localhost:8080' \
  -H 'Idempotency-Key: 123e4567-e89b-42d3-a456-426614174000' \
  --data '{"email":"local@example.test","username":"localplayer","password":"Local-only-test-password-2026!"}'
```

Après vérification, le compte peut se connecter via
`POST http://localhost:8080/api/v1/auth/login` :

```sh
curl -i http://localhost:8080/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -H 'Origin: http://localhost:8080' \
  --data '{"identifier":"local@example.test","password":"Local-only-test-password-2026!"}'
```

Cette valeur de mot de passe n’est qu’un exemple pour les essais locaux;
choisir un mot de passe distinct en dehors de cet environnement.
L’interface d’inscription/connexion Web sera fournie par le lot UI; en
attendant, l’API est joignable directement ou via nginx sous `/api/v1/`.
Le conteneur local embarque seulement une entrée factice de liste de mots de
passe compromis afin que le flux d’inscription puisse être exercé; ce n’est
pas une vraie liste de contrôle et elle ne doit jamais être utilisée en
production. Le déploiement doit fournir une liste réelle et maintenue.

Les volumes nommés PostgreSQL et Mailpit (ainsi que ceux de Redis/MinIO si le
profil auxiliaire a été démarré) survivent à `down`.
Redémarrer sans perdre les données avec :

```sh
docker compose down
docker compose up --build --wait
```

Les migrations déjà déployées sont ignorées par Prisma lors des relances.
Pour exécuter manuellement le même déploiement de migrations après démarrage
de PostgreSQL :

```sh
docker compose run --rm migrate
```

Pour réinitialiser complètement la base et toutes les données locales
(destructif), supprimer les volumes puis recréer la stack :

```sh
docker compose down -v
docker compose up --build --wait
```

Toutes les valeurs déterministes de `.env.example` (y compris les secrets de
signature/fingerprint, mots de passe et origine HTTP) sont exclusivement
destinées à `localhost`. Ne jamais les réutiliser en production, sur un réseau
partagé ou un hôte public; remplacer par des secrets aléatoires et une
configuration HTTPS dédiée. Compose et ces images ne sont pas une proposition
de topologie de production. L’environnement d’hébergement institutionnel reste
à inventorier.

La CI exécute formatage, lint, vérification de types, build, tests, audit des
dépendances de production et détection de secrets. Dependabot propose les mises
à jour des dépendances npm et des actions GitHub.

## Structure

| Chemin            | Responsabilité                                                |
| ----------------- | ------------------------------------------------------------- |
| `apps/web`        | Interface React, TypeScript et Vite                           |
| `apps/api`        | API NestJS et test unitaire                                   |
| `services/runner` | Contrat de responsabilité du futur service d’exécution isolée |
| `services/assets` | Contrat de responsabilité du futur service de ressources      |
| `infra`           | Emplacement des futurs éléments d’infrastructure              |
| `docs`            | Architecture et décisions techniques                          |

Voir [l’architecture](docs/architecture.md) et la
[décision de stack 0001](docs/decisions/0001-stack.md), ainsi que le
[découpage de la phase 1](docs/phase1-mvp-plan.md).
