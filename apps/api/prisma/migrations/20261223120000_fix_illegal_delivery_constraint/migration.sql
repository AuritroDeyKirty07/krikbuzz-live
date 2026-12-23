-- Replace the one-way legality check with a bidirectional rule.
ALTER TABLE "Ball"
  DROP CONSTRAINT "Ball_illegalExtras_require_illegalDelivery";

ALTER TABLE "Ball"
  ADD CONSTRAINT "Ball_illegalExtras_require_illegalDelivery"
  CHECK (
    ("isLegalDelivery" = TRUE AND "wideRuns" = 0 AND "noBallRuns" = 0)
    OR
    ("isLegalDelivery" = FALSE AND ("wideRuns" > 0 OR "noBallRuns" > 0))
  );
