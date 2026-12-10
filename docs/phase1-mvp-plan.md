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
| P1-1 | Catalogue et scoring API | Modèles/migration réversibles pour thèmes, défis versionnés, soumissions et meilleurs scores; lecture publique paginée; CRUD réservé à `challenge:write`; scoring et classement joueurs; tests unitaires et HTTP. Les solutions/tests cachés ne sont jamais renvoyés aux clients. | P1-0 |
| P1-2 | Interface web MVP | Catalogue et détail accessibles, soumission d’une solution, résultat/score et classement; écrans d’administration réservés aux permissions; tests des parcours et états d’erreur. | P1-0 |
| P1-3 | Frontière runner | Contrat versionné requête/réponse et client vers un runner isolé configuré; délais et limites explicites; indisponibilité signalée sans faux succès. Aucun `eval`, `exec` ou fallback local. Tests du protocole et de l’échec fermé. | P1-0 |
| P1-4 | Intégration | Fusionner les trois branches, aligner les contrats, valider migrations et parcours, exécuter format, lint, types, build et tests, puis retirer worktrees et branches temporaires. | P1-1, P1-2, P1-3 |

P1-1, P1-2 et P1-3 ne modifient pas les mêmes zones du dépôt et peuvent avancer
en parallèle après stabilisation de ce contrat. Chaque contribution est faite
sur sa propre branche `feat/phase1-*`, dans un worktree distinct; la branche
principale ne reçoit que les fusions après vérification.

## Contrats fonctionnels à respecter

- API versionnée sous `/api/v1`; pages publiques lisibles sans session.
- Administration protégée par la permission `challenge:write`, vérifiée par le
  garde RBAC existant. Aucun rôle administrateur n’est provisionné implicitement.
- Un défi de tri comporte une thématique, difficulté 1–5, énoncé, langage(s)
  autorisé(s), limites, points de base, bonus de performance et jeux de tests
  visibles/cachés. Le contenu caché reste côté serveur/runner.
- Une soumission n’est réussie que si tous les tests passent. Les exécutions de
  référence sont répétées cinq fois; le temps CPU médian et la formule de la
  section 4.3 déterminent le bonus, avec la tolérance de ±5 % prévue par la
  spécification. Les résultats d’une même tentative sont idempotents.
- Le runner est un service isolé hors du processus API. Tant qu’un runner
  conforme n’est pas configuré, la soumission échoue explicitement en
  indisponibilité; elle ne doit ni prétendre avoir été évaluée ni exécuter le
  code localement.
- Le classement des joueurs utilise le meilleur score par joueur et défi; les
  entrées à égalité ont un ordre déterministe.

## Critères de fin

Les parcours visiteur/joueur/admin sont testés, les contrôles d’accès et la
confidentialité des tests cachés sont vérifiés, et l’application compile et
passe ses suites ciblées. Toute dépendance de déploiement (base, secrets,
runner et langages effectivement activés) est documentée; l’absence de ces
prérequis ne produit jamais un résultat de réussite fictif.
