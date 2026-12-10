# Phase 1 — MVP défis de tri

## Périmètre

La phase 1 suit la feuille de route de la spécification fonctionnelle (section
15) : défis de tri, exécution isolée, scoring, classement individuel,
thématiques, administration des défis et tests unitaires/E2E de base. Elle
réutilise l’authentification et les rôles livrés en phase 0.

Le parcours visé est : parcourir les thèmes et défis publiés, ouvrir un défi,
envoyer une solution dans un langage activé, consulter son résultat et son
score, puis voir le classement public. Un administrateur autorisé peut créer,
modifier, publier et archiver les thèmes et défis.

Sont hors périmètre : équipes, cours et prérequis, events, défis autres que le
tri, monnaie, boss, chat, fonctionnalités temps réel et exécution dans le
processus de l’API.

## Découpage des tâches

| ID | Travail | Livrable et critères d’acceptation | Dépendances |
| --- | --- | --- | --- |
| P1-0 | Contrat et plan | Présent document : périmètre, API, règle de score, frontière runner, tâches et critères de fin. | — |
| P1-1 | Catalogue et scoring API | Modèles/migration réversibles pour thèmes, défis versionnés, soumissions et meilleurs scores; lecture publique paginée; CRUD réservé à `challenge:write`; scoring et classement joueurs; tests unitaires et HTTP. Les solutions/tests cachés ne sont jamais renvoyés aux clients. L’effacement différé anonymise le joueur sans perdre ses scores ni conserver son code soumis. | P1-0 |
| P1-2 | Interface web MVP | Catalogue et détail accessibles, soumission d’une solution, résultat/score et classement; écrans d’administration réservés aux permissions; tests des parcours et états d’erreur. | P1-0 |
| P1-3 | Frontière runner | Contrat versionné requête/réponse et client vers un runner isolé configuré; délais et limites explicites; indisponibilité signalée sans faux succès. Aucun `eval`, `exec` ou fallback local. Tests du protocole et de l’échec fermé. | P1-0 |
| P1-4 | Intégration | Fusionner les trois branches, aligner les contrats, valider migrations et parcours, exécuter format, lint, types, build et tests, puis retirer worktrees et branches temporaires. | P1-1, P1-2, P1-3 |

P1-1, P1-2 et P1-3 ne modifient pas les mêmes zones du dépôt et peuvent avancer
en parallèle après stabilisation de ce contrat. Chaque contribution est faite
sur sa propre branche `feat/phase1-*`, dans un worktree distinct; la branche
principale ne reçoit que les fusions après vérification.

## Contrats fonctionnels à respecter

- API versionnée sous `/api/v1`; pages publiques lisibles sans session.
- Contrat HTTP partagé entre API et web :
  - `GET /themes` → `{ items: [{ id, name, slug, description,
    challengeCount }] }`.
  - `GET /challenges?theme=&difficulty=&cursor=&limit=` → `{ items, nextCursor }`;
    `GET /challenges/{id}` renvoie l’objet public
    `{ id, slug, title, statement, difficulty, basePoints, theme: { id, name,
    slug }, languages, limits: { cpuTimeMs, memoryMb, wallTimeMs, outputBytes } }`.
    Aucun test caché ni solution de référence dans ces réponses.
  - `POST /challenges/{id}/submissions` avec `Idempotency-Key` et
    `{ language, source }` → résultat évalué `{ id, status, testsPassed,
    totalTests, score, cpuTimeMs, createdAt }`. Échec runner = HTTP 503.
  - `GET /leaderboards/players?cursor=&limit=` → `{ items: [{ rank,
    userId, username, score }] , nextCursor }`.
  - `GET /me/permissions` → `{ permissions: [...] }` pour reconstruire les
    capacités de l’interface après rechargement; cette route exige une session.
  - `GET /admin/themes` et `GET /admin/challenges` listent aussi les brouillons.
    `POST /admin/themes` reçoit `{ name, slug, description, status? }`;
    `PATCH /admin/themes/{id}` met à jour un thème et son état.
    `POST /admin/challenges` reçoit `{ themeId, slug, title, statement,
    difficulty, basePoints, perfMax, optimalCpuMs, maxCpuMs, languages, limits,
    visibleTests, hiddenTests, status? }`. `PATCH /admin/challenges/{id}`
    accepte ces champs partiellement; omettre `hiddenTests` conserve le jeu
    chiffré existant. `DELETE /admin/challenges/{id}` archive logiquement un
    défi.
- Administration protégée par la permission `challenge:write`, vérifiée par le
  garde RBAC existant. Aucun rôle administrateur n’est provisionné implicitement.
- Un défi de tri comporte une thématique, difficulté 1–5, énoncé, langage(s)
  autorisé(s), limites, points de base, bonus de performance et jeux de tests
  visibles/cachés. Le contenu caché reste côté serveur/runner et est chiffré au
  repos avec AES-256-GCM; la clé vient de la configuration d’environnement,
  jamais du dépôt.
- Une soumission n’est réussie que si tous les tests passent. Les exécutions de
  référence sont répétées cinq fois; le temps CPU médian et la formule de la
  section 4.3 déterminent le bonus, avec la tolérance de ±5 % prévue par la
  spécification. Les résultats d’une même tentative sont idempotents.
- Le runner est un service isolé hors du processus API. Tant qu’un runner
  conforme n’est pas configuré, la soumission échoue explicitement en
  indisponibilité; elle ne doit ni prétendre avoir été évaluée ni exécuter le
  code localement.
- Protocole interne du runner : `POST {RUNNER_URL}/v1/executions`, authentifié
  par un secret d’environnement dédié. La requête versionnée contient
  `submissionId`, `language`, `source`, les tests d’entrée/résultat attendus et
  les limites CPU, mémoire, durée murale et sortie. La réponse ne contient que
  `status`, le nombre de tests passés/total et cinq mesures CPU; l’API calcule
  le score et ne divulgue pas les tests ni les sorties internes. Erreur, délai
  dépassé ou réponse invalide = échec explicite, jamais un score positif.
- Le classement des joueurs utilise le meilleur score par joueur et défi; les
  entrées à égalité ont un ordre déterministe. Dès une demande d’effacement,
  le nom public devient « Joueur supprimé »; après le délai de 30 jours,
  l’identité et le code des soumissions sont supprimés/anonymisés tandis que
  les scores agrégés restent associés à un identifiant anonyme sans lien avec
  l’ancien compte.

## Critères de fin

Les parcours visiteur/joueur/admin sont testés, les contrôles d’accès et la
confidentialité des tests cachés sont vérifiés, et l’application compile et
passe ses suites ciblées. Toute dépendance de déploiement (base, secrets,
runner et langages effectivement activés) est documentée; l’absence de ces
prérequis ne produit jamais un résultat de réussite fictif.
