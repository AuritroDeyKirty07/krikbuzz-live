-- Add explicit innings lifecycle state.
CREATE TYPE "InningsStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

ALTER TABLE "Innings"
  ADD COLUMN "status" "InningsStatus" NOT NULL DEFAULT 'IN_PROGRESS';
