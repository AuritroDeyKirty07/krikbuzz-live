import { Router } from "express";
import { createMatch, listMatches, startMatch } from "../controllers/match.controller";
import { authenticate, requireAdmin } from "../middleware/auth.middleware";
import { createInnings } from "../controllers/innings.controller";

const matchRouter = Router();

matchRouter.get("/", listMatches);
matchRouter.post("/", authenticate, requireAdmin, createMatch);
matchRouter.post("/:matchId/innings", authenticate, requireAdmin, createInnings);
matchRouter.post("/:matchId/start", authenticate, requireAdmin, startMatch);

export default matchRouter;
