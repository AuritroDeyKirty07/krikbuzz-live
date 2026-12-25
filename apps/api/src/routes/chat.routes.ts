import { Router } from "express";
import { createChatMessage } from "../controllers/chat.controller";
import { authenticate } from "../middleware/auth.middleware";

const chatRouter = Router({ mergeParams: true });

chatRouter.post("/", authenticate, createChatMessage);

export default chatRouter;
