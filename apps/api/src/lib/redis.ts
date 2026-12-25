import Redis from "ioredis";
import { environment } from "../config";

export const redis = new Redis(environment.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    retryStrategy: (attempt) => Math.min(attempt * 200, 2000)
});

redis.on("error", (error: Error) => {
    console.error("Redis connection error.", error.message);
});

export async function closeRedis(): Promise<void> {
    if (redis.status === "end") return;
    await redis.quit();
}
