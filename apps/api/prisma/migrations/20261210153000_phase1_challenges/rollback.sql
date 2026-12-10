ALTER TABLE "player_best_scores" DROP CONSTRAINT IF EXISTS "player_best_scores_challenge_id_fkey";
ALTER TABLE "player_best_scores" DROP CONSTRAINT IF EXISTS "player_best_scores_user_id_fkey";
ALTER TABLE "submissions" DROP CONSTRAINT IF EXISTS "submissions_challenge_id_fkey";
ALTER TABLE "submissions" DROP CONSTRAINT IF EXISTS "submissions_user_id_fkey";
ALTER TABLE "challenges" DROP CONSTRAINT IF EXISTS "challenges_theme_id_fkey";

DROP TABLE IF EXISTS "player_best_scores";
DROP TABLE IF EXISTS "submissions";
DROP TABLE IF EXISTS "challenges";
DROP TABLE IF EXISTS "themes";
DROP TYPE IF EXISTS "SubmissionStatus";
DROP TYPE IF EXISTS "ChallengeStatus";

DELETE FROM "role_permissions"
WHERE "permission_id" IN (
    SELECT "id" FROM "permissions" WHERE "code" = 'challenge:write'
);
DELETE FROM "permissions" WHERE "code" = 'challenge:write';
