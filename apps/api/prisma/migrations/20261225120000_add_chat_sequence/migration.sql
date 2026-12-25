/*
  Chat writes must be stopped while this migration runs. The backfill assigns
  deterministic match-scoped sequences to existing approved messages.
*/

ALTER TABLE "Match" ADD COLUMN "nextChatSeq" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "ChatMessage" ADD COLUMN "seq" INTEGER;

WITH ranked_approved AS (
    SELECT
        "id",
        ROW_NUMBER() OVER (
            PARTITION BY "matchId"
            ORDER BY "createdAt" ASC, "id" ASC
        )::INTEGER AS "seq"
    FROM "ChatMessage"
    WHERE "moderationStatus" = 'APPROVED'
)
UPDATE "ChatMessage" AS message
SET "seq" = ranked."seq"
FROM ranked_approved AS ranked
WHERE message."id" = ranked."id";

UPDATE "Match" AS match
SET "nextChatSeq" = COALESCE(
    (
        SELECT MAX(message."seq") + 1
        FROM "ChatMessage" AS message
        WHERE message."matchId" = match."id"
          AND message."seq" IS NOT NULL
    ),
    1
);

CREATE UNIQUE INDEX "ChatMessage_matchId_seq_key" ON "ChatMessage"("matchId", "seq");
