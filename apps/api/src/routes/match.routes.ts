import { Router } from "express";
import { createMatch, listMatches, startMatch } from "../controllers/match.controller";
import { authenticate, requireAdmin } from "../middleware/auth.middleware";
import { createInnings } from "../controllers/innings.controller";
import { listMatchBalls } from "../controllers/ball.controller";
import { leaderboard, submitPrediction } from "../controllers/prediction.controller";
import chatRouter from "./chat.routes";
import { listChatMessages } from "../controllers/chat.controller";

const matchRouter = Router();

matchRouter.get("/", listMatches);
matchRouter.post("/", authenticate, requireAdmin, createMatch);
matchRouter.post("/:matchId/innings", authenticate, requireAdmin, createInnings);
matchRouter.post("/:matchId/start", authenticate, requireAdmin, startMatch);
matchRouter.get("/:matchId/balls", listMatchBalls);
matchRouter.post("/:matchId/predictions", authenticate, submitPrediction);
matchRouter.get("/:matchId/leaderboard", leaderboard);
matchRouter.get("/:matchId/chat", listChatMessages);
matchRouter.use("/:matchId/chat", chatRouter);

export default matchRouter;
