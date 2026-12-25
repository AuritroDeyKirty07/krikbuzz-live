import express from "express";
import cors from "cors";
import helmet from "helmet";
import { createServer } from "node:http";
import { environment } from "./config";
import authRouter from "./routes/auth.routes";
import matchRouter from "./routes/match.routes";
import inningsRouter from "./routes/innings.routes";
import { attachSocketServer } from "./realtime/socket.server";
import { closeRedis } from "./lib/redis";

const app = express();

// Middleware
app.use(helmet());

app.use(
    cors({
        origin: environment.WEB_ORIGIN,
        credentials: true
    })
);

app.use(express.json());
app.use("/api/auth", authRouter);
app.use("/api/matches", matchRouter);
app.use("/api/innings", inningsRouter);

// Health check
app.get("/api/health", (_req, res) => {
    res.status(200).json({
        status: "ok"
    });
});

export const httpServer = createServer(app);
attachSocketServer(httpServer);

if (require.main === module) {
    httpServer.listen(environment.PORT, () => {
        console.log(`Krikbuzz API running on port ${environment.PORT}`);
    });

    const shutdown = async (signal: string) => {
        console.log(`Received ${signal}; shutting down.`);
        httpServer.close(async () => {
            await closeRedis();
            process.exit(0);
        });
    };

    process.once("SIGINT", () => void shutdown("SIGINT"));
    process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

export default app;
