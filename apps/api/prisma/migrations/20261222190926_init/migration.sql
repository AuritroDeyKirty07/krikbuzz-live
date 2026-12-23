-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('UPCOMING', 'LIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "PredictionBucket" AS ENUM ('BUCKET_0_5', 'BUCKET_6_10', 'BUCKET_11_PLUS');

-- CreateEnum
CREATE TYPE "ModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'USER',
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Match" (
    "id" TEXT NOT NULL,
    "homeTeam" TEXT NOT NULL,
    "awayTeam" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'UPCOMING',
    "startTime" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Innings" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "inningsNumber" INTEGER NOT NULL,
    "battingTeam" TEXT NOT NULL,
    "bowlingTeam" TEXT NOT NULL,
    "totalRuns" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "legalBalls" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Innings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ball" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "inningsId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "overNumber" INTEGER NOT NULL,
    "ballInOver" INTEGER NOT NULL,
    "runsOffBat" INTEGER NOT NULL DEFAULT 0,
    "wideRuns" INTEGER NOT NULL DEFAULT 0,
    "noBallRuns" INTEGER NOT NULL DEFAULT 0,
    "byeRuns" INTEGER NOT NULL DEFAULT 0,
    "legByeRuns" INTEGER NOT NULL DEFAULT 0,
    "penaltyRuns" INTEGER NOT NULL DEFAULT 0,
    "extraRuns" INTEGER NOT NULL DEFAULT 0,
    "totalRuns" INTEGER NOT NULL DEFAULT 0,
    "isLegalDelivery" BOOLEAN NOT NULL DEFAULT true,
    "isWicket" BOOLEAN NOT NULL DEFAULT false,
    "wicketType" TEXT,
    "aiCommentary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ball_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prediction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "inningsId" TEXT NOT NULL,
    "overNumber" INTEGER NOT NULL,
    "bucket" "PredictionBucket" NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Prediction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "moderationStatus" "ModerationStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Match_status_startTime_idx" ON "Match"("status", "startTime");

-- CreateIndex
CREATE INDEX "Match_startTime_idx" ON "Match"("startTime");

-- CreateIndex
CREATE UNIQUE INDEX "Innings_matchId_inningsNumber_key" ON "Innings"("matchId", "inningsNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Innings_id_matchId_key" ON "Innings"("id", "matchId");

-- CreateIndex
CREATE INDEX "Ball_inningsId_seq_idx" ON "Ball"("inningsId", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "Ball_matchId_seq_key" ON "Ball"("matchId", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "Ball_inningsId_overNumber_ballInOver_key" ON "Ball"("inningsId", "overNumber", "ballInOver");

-- CreateIndex
CREATE INDEX "Prediction_inningsId_overNumber_points_idx" ON "Prediction"("inningsId", "overNumber", "points");

-- CreateIndex
CREATE INDEX "Prediction_userId_createdAt_idx" ON "Prediction"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Prediction_userId_inningsId_overNumber_key" ON "Prediction"("userId", "inningsId", "overNumber");

-- CreateIndex
CREATE INDEX "ChatMessage_matchId_createdAt_idx" ON "ChatMessage"("matchId", "createdAt");

-- CreateIndex
CREATE INDEX "ChatMessage_userId_createdAt_idx" ON "ChatMessage"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_inningsId_matchId_fkey" FOREIGN KEY ("inningsId", "matchId") REFERENCES "Innings"("id", "matchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_inningsId_fkey" FOREIGN KEY ("inningsId") REFERENCES "Innings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =====================================================
-- Custom data-integrity constraints
-- =====================================================

-- INNINGS
ALTER TABLE "Innings"
  ADD CONSTRAINT "Innings_inningsNumber_positive"
    CHECK ("inningsNumber" >= 1),
  ADD CONSTRAINT "Innings_totalRuns_nonnegative"
    CHECK ("totalRuns" >= 0),
  ADD CONSTRAINT "Innings_wickets_valid"
    CHECK ("wickets" BETWEEN 0 AND 10),
  ADD CONSTRAINT "Innings_legalBalls_nonnegative"
    CHECK ("legalBalls" >= 0);

-- BALL
ALTER TABLE "Ball"
  ADD CONSTRAINT "Ball_seq_positive"
    CHECK ("seq" >= 1),
  ADD CONSTRAINT "Ball_overNumber_positive"
    CHECK ("overNumber" >= 1),
  ADD CONSTRAINT "Ball_ballInOver_positive"
    CHECK ("ballInOver" >= 1),

  ADD CONSTRAINT "Ball_runsOffBat_nonnegative"
    CHECK ("runsOffBat" >= 0),
  ADD CONSTRAINT "Ball_wideRuns_nonnegative"
    CHECK ("wideRuns" >= 0),
  ADD CONSTRAINT "Ball_noBallRuns_nonnegative"
    CHECK ("noBallRuns" >= 0),
  ADD CONSTRAINT "Ball_byeRuns_nonnegative"
    CHECK ("byeRuns" >= 0),
  ADD CONSTRAINT "Ball_legByeRuns_nonnegative"
    CHECK ("legByeRuns" >= 0),
  ADD CONSTRAINT "Ball_penaltyRuns_nonnegative"
    CHECK ("penaltyRuns" >= 0),
  ADD CONSTRAINT "Ball_extraRuns_nonnegative"
    CHECK ("extraRuns" >= 0),
  ADD CONSTRAINT "Ball_totalRuns_nonnegative"
    CHECK ("totalRuns" >= 0),

  ADD CONSTRAINT "Ball_extraRuns_matches_components"
    CHECK (
      "extraRuns" =
        "wideRuns" +
        "noBallRuns" +
        "byeRuns" +
        "legByeRuns" +
        "penaltyRuns"
    ),

  ADD CONSTRAINT "Ball_totalRuns_matches_components"
    CHECK ("totalRuns" = "runsOffBat" + "extraRuns"),

  ADD CONSTRAINT "Ball_wicketType_consistency"
    CHECK (
      ("isWicket" = TRUE AND "wicketType" IS NOT NULL)
      OR
      ("isWicket" = FALSE AND "wicketType" IS NULL)
    ),

  ADD CONSTRAINT "Ball_illegalExtras_require_illegalDelivery"
    CHECK (
      ("wideRuns" = 0 AND "noBallRuns" = 0)
      OR "isLegalDelivery" = FALSE
    );

-- PREDICTION
ALTER TABLE "Prediction"
  ADD CONSTRAINT "Prediction_overNumber_positive"
    CHECK ("overNumber" >= 1),
  ADD CONSTRAINT "Prediction_points_nonnegative"
    CHECK ("points" >= 0);

    -- Additional cricket extras consistency rules
ALTER TABLE "Ball"
  ADD CONSTRAINT "Ball_wide_extras_consistency"
    CHECK (
      "wideRuns" = 0
      OR (
        "runsOffBat" = 0
        AND "noBallRuns" = 0
        AND "byeRuns" = 0
        AND "legByeRuns" = 0
      )
    ),

  ADD CONSTRAINT "Ball_bye_legbye_mutually_exclusive"
    CHECK (
      NOT ("byeRuns" > 0 AND "legByeRuns" > 0)
    ),

  ADD CONSTRAINT "Ball_noBall_penalty_valid"
    CHECK ("noBallRuns" IN (0, 1)),

  ADD CONSTRAINT "Ball_wicketType_nonempty"
    CHECK (
      "wicketType" IS NULL
      OR LENGTH(TRIM("wicketType")) > 0
    );