import { randomUUID } from "node:crypto";
import { redis } from "../lib/redis";

const WINDOW_MS = 10_000;
const MAX_REQUESTS = 5;
const KEY_PREFIX = "krikbuzz:chat-rate-limit:";

const slidingWindowScript = `
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local maximum = tonumber(ARGV[3])
local requestId = ARGV[4]

redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, now - window)
local count = redis.call('ZCARD', KEYS[1])

if count >= maximum then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  local retryAfter = window - (now - tonumber(oldest[2]))
  return { 0, retryAfter }
end

redis.call('ZADD', KEYS[1], now, requestId)
redis.call('PEXPIRE', KEYS[1], window)
return { 1, 0 }
`;

export type ChatRateLimitResult = {
    allowed: boolean;
    retryAfterSeconds: number;
};

export class RateLimitServiceUnavailableError extends Error {
    constructor() {
        super("Rate limiting service is unavailable.");
        this.name = "RateLimitServiceUnavailableError";
    }
}

export async function checkChatRateLimit(userId: string): Promise<ChatRateLimitResult> {
    const key = `${KEY_PREFIX}${userId}`;
    const requestId = randomUUID();
    const now = Date.now();

    try {
        const result = await redis.eval(
            slidingWindowScript,
            1,
            key,
            now,
            WINDOW_MS,
            MAX_REQUESTS,
            requestId
        ) as [number, number];
        const allowed = Number(result[0]) === 1;
        return {
            allowed,
            retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil(Number(result[1]) / 1000))
        };
    } catch (error) {
        throw new RateLimitServiceUnavailableError();
    }
}
