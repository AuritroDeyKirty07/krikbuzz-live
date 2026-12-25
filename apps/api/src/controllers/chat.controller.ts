import type { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { RateLimitServiceUnavailableError, checkChatRateLimit } from "../services/chat-rate-limit.service";
import { ModerationServiceError, moderateChatText } from "../services/chat-moderation.service";
import { chatHistoryQuerySchema, createChatMessageSchema } from "../schemas/chat.schema";
import { publishChatMessage } from "../realtime/socket.server";

const messageSelect = {
    id: true,
    matchId: true,
    userId: true,
    text: true,
    seq: true,
    createdAt: true,
    user: { select: { name: true } }
} as const;

function safeMessage(message: { id: string; matchId: string; userId: string; text: string; createdAt: Date; seq: number | null; user: { name: string } }) {
    return {
        id: message.id,
        matchId: message.matchId,
        userId: message.userId,
        name: message.user.name,
        text: message.text,
        createdAt: message.createdAt,
        seq: message.seq
    };
}

function encodeCursor(createdAt: Date, id: string): string {
    return Buffer.from(JSON.stringify({ createdAt: createdAt.toISOString(), id }), "utf8").toString("base64url");
}

function decodeCursor(value: string): { createdAt: Date; id: string } | undefined {
    try {
        const decoded = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as { createdAt?: unknown; id?: unknown };
        if (typeof decoded.createdAt !== "string" || typeof decoded.id !== "string" || decoded.id.length === 0) return undefined;
        const timestamp = new Date(decoded.createdAt);
        if (Number.isNaN(timestamp.getTime()) || timestamp.toISOString() !== decoded.createdAt) return undefined;
        return { createdAt: timestamp, id: decoded.id };
    } catch {
        return undefined;
    }
}

export async function listChatMessages(req: Request, res: Response): Promise<void> {
    const matchId = req.params.matchId;
    if (typeof matchId !== "string") {
        res.status(400).json({ error: "Invalid match id." });
        return;
    }
    const parsed = chatHistoryQuerySchema.safeParse(req.query);
    if (!parsed.success) {
        res.status(400).json({ error: "Invalid chat history query." });
        return;
    }
    const cursor = parsed.data.after ? decodeCursor(parsed.data.after) : undefined;
    if (parsed.data.after && !cursor) {
        res.status(400).json({ error: "Invalid chat history cursor." });
        return;
    }

    try {
        const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
        if (!match) {
            res.status(404).json({ error: "Match not found." });
            return;
        }
        const messages = await prisma.chatMessage.findMany({
            where: {
                matchId,
                moderationStatus: "APPROVED",
                ...(parsed.data.afterSeq !== undefined ? { seq: { gt: parsed.data.afterSeq } } : cursor ? {
                    OR: [
                        { createdAt: { gt: cursor.createdAt } },
                        { createdAt: cursor.createdAt, id: { gt: cursor.id } }
                    ]
                } : {})
            },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            take: parsed.data.limit + 1,
            select: messageSelect
        });
        const hasMore = messages.length > parsed.data.limit;
        const page = hasMore ? messages.slice(0, parsed.data.limit) : messages;
        res.status(200).json({
            messages: page.map(safeMessage),
            ...(hasMore ? { nextCursor: encodeCursor(page[page.length - 1].createdAt, page[page.length - 1].id) } : {})
        });
    } catch (error) {
        console.error("Chat history lookup failed.", error);
        res.status(500).json({ error: "Unable to load chat history." });
    }
}

export async function createChatMessage(req: Request, res: Response): Promise<void> {
    const matchId = req.params.matchId;
    if (typeof matchId !== "string") {
        res.status(400).json({ error: "Invalid match id." });
        return;
    }
    const parsed = createChatMessageSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: "Invalid chat message." });
        return;
    }
    const user = req.authenticatedUser;
    if (!user) {
        res.status(401).json({ error: "Unauthorized." });
        return;
    }

    try {
        const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
        if (!match) {
            res.status(404).json({ error: "Match not found." });
            return;
        }

        const rateLimit = await checkChatRateLimit(user.id);
        if (!rateLimit.allowed) {
            res.setHeader("Retry-After", rateLimit.retryAfterSeconds);
            res.status(429).json({ error: "Chat rate limit exceeded.", retryAfterSeconds: rateLimit.retryAfterSeconds });
            return;
        }

        const moderation = await moderateChatText(parsed.data.text);
        const message = moderation.status === "APPROVED"
            ? await prisma.$transaction(async (tx) => {
                const locked = await tx.$queryRaw<Array<{ nextChatSeq: number }>>`
                    SELECT "nextChatSeq" FROM "Match" WHERE "id" = ${matchId} FOR UPDATE
                `;
                if (locked.length === 0) throw new Error("Match not found.");
                const seq = locked[0].nextChatSeq;
                await tx.match.update({ where: { id: matchId }, data: { nextChatSeq: { increment: 1 } } });
                return tx.chatMessage.create({
                    data: { matchId, userId: user.id, text: parsed.data.text, moderationStatus: moderation.status, seq },
                    select: messageSelect
                });
            })
            : await prisma.chatMessage.create({
                data: { matchId, userId: user.id, text: parsed.data.text, moderationStatus: moderation.status },
                select: messageSelect
            });
        const safe = safeMessage(message);

        if (moderation.status === "REJECTED") {
            res.status(422).json({ error: "Message rejected by moderation." });
            return;
        }

        await publishChatMessage({ matchId, message: safe });
        res.status(201).json({ message: safe });
    } catch (error) {
        if (error instanceof RateLimitServiceUnavailableError || error instanceof ModerationServiceError) {
            res.status(503).json({ error: "Chat service is temporarily unavailable." });
            return;
        }
        console.error("Chat message creation failed.", error);
        res.status(500).json({ error: "Unable to submit chat message." });
    }
}
