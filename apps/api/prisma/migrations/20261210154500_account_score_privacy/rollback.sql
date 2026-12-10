ALTER TABLE "player_best_scores"
    DROP COLUMN IF EXISTS "identity_hidden",
    DROP COLUMN IF EXISTS "username";

UPDATE "player_best_scores" AS score
SET "user_id" = "user"."id"
FROM "users" AS "user"
WHERE "score"."user_id" = "user"."player_id";

ALTER TABLE "player_best_scores"
    ADD CONSTRAINT "player_best_scores_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

DROP INDEX IF EXISTS "users_player_id_key";
ALTER TABLE "users" DROP COLUMN IF EXISTS "player_id";
