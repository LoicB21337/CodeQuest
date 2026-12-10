CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE "users"
    ADD COLUMN "player_id" UUID;

UPDATE "users" SET "player_id" = gen_random_uuid() WHERE "player_id" IS NULL;
ALTER TABLE "users"
    ALTER COLUMN "player_id" SET NOT NULL;
CREATE UNIQUE INDEX "users_player_id_key" ON "users"("player_id");

ALTER TABLE "player_best_scores"
    DROP CONSTRAINT IF EXISTS "player_best_scores_user_id_fkey",
    ADD COLUMN "username" VARCHAR(20) NOT NULL DEFAULT 'Joueur supprimé',
    ADD COLUMN "identity_hidden" BOOLEAN NOT NULL DEFAULT true;

UPDATE "player_best_scores" AS score
SET
    "user_id" = "user"."player_id",
    "username" = CASE
        WHEN "user"."deletion_requested_at" IS NULL THEN "user"."username"
        ELSE 'Joueur supprimé'
    END,
    "identity_hidden" = ("user"."deletion_requested_at" IS NOT NULL)
FROM "users" AS "user"
WHERE "score"."user_id" = "user"."id";
