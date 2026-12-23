import { Router } from "express";
import { recordBall, listBalls } from "../controllers/ball.controller";
import { completeInnings } from "../controllers/innings.controller";
import { authenticate, requireAdmin } from "../middleware/auth.middleware";

const inningsRouter = Router();

inningsRouter.post("/:inningsId/balls", authenticate, requireAdmin, recordBall);
inningsRouter.post("/:inningsId/complete", authenticate, requireAdmin, completeInnings);
inningsRouter.get("/:inningsId/balls", listBalls);

export default inningsRouter;
