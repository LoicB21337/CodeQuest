CREATE TYPE "ChallengeStatus" AS ENUM ('draft', 'published', 'archived');
CREATE TYPE "SubmissionStatus" AS ENUM ('passed', 'failed', 'runner_error');

CREATE TABLE "themes" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "description" VARCHAR(2000) NOT NULL DEFAULT '',
    "status" "ChallengeStatus" NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "themes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "themes_slug_key" ON "themes"("slug");

CREATE TABLE "challenges" (
    "id" UUID NOT NULL,
    "theme_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "slug" VARCHAR(120) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "statement" VARCHAR(10000) NOT NULL,
    "difficulty" INTEGER NOT NULL,
    "base_points" INTEGER NOT NULL,
    "perf_max" INTEGER NOT NULL,
    "optimal_cpu_ms" INTEGER NOT NULL,
    "max_cpu_ms" INTEGER NOT NULL,
    "languages" JSONB NOT NULL,
    "limits" JSONB NOT NULL,
    "visible_tests" JSONB NOT NULL,
    "hidden_tests_ciphertext" BYTEA NOT NULL,
    "hidden_tests_iv" BYTEA NOT NULL,
    "hidden_tests_tag" BYTEA NOT NULL,
    "status" "ChallengeStatus" NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "challenges_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "challenges_themeId_slug_version_key" ON "challenges"("theme_id", "slug", "version");
CREATE INDEX "challenges_status_created_at_idx" ON "challenges"("status", "created_at");
ALTER TABLE "challenges"
    ADD CONSTRAINT "challenges_theme_id_fkey"
    FOREIGN KEY ("theme_id") REFERENCES "themes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "submissions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "challenge_id" UUID NOT NULL,
    "challenge_version" INTEGER NOT NULL,
    "language" VARCHAR(40) NOT NULL,
    "source_ciphertext" BYTEA NOT NULL,
    "source_iv" BYTEA NOT NULL,
    "source_tag" BYTEA NOT NULL,
    "idempotency_key_hash" BYTEA NOT NULL,
    "status" "SubmissionStatus" NOT NULL,
    "tests_passed" INTEGER NOT NULL,
    "total_tests" INTEGER NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "cpu_time_ms" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "submissions_user_id_challenge_id_idempotency_key_hash_key"
    ON "submissions"("user_id", "challenge_id", "idempotency_key_hash");
CREATE INDEX "submissions_challenge_id_status_created_at_idx"
    ON "submissions"("challenge_id", "status", "created_at");
CREATE INDEX "submissions_user_id_score_idx" ON "submissions"("user_id", "score");
ALTER TABLE "submissions"
    ADD CONSTRAINT "submissions_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "submissions_challenge_id_fkey"
    FOREIGN KEY ("challenge_id") REFERENCES "challenges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "player_best_scores" (
    "user_id" UUID NOT NULL,
    "challenge_id" UUID NOT NULL,
    "score" INTEGER NOT NULL,
    "submission_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "player_best_scores_pkey" PRIMARY KEY ("user_id", "challenge_id")
);
CREATE INDEX "player_best_scores_score_idx" ON "player_best_scores"("score");
ALTER TABLE "player_best_scores"
    ADD CONSTRAINT "player_best_scores_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "player_best_scores_challenge_id_fkey"
    FOREIGN KEY ("challenge_id") REFERENCES "challenges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "permissions" ("id", "code", "description")
VALUES ('00000000-0000-4000-8000-000000000004', 'challenge:write', 'Manage themes and challenges')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role_row."id", permission_row."id"
FROM "roles" AS role_row
CROSS JOIN "permissions" AS permission_row
WHERE role_row."code" = 'administrator'
  AND permission_row."code" = 'challenge:write'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
