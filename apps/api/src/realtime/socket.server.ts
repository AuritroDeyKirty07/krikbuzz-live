import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import { environment } from "../config";
import { prisma } from "../lib/prisma";
import { authenticateSocket } from "./socket.auth";
import type { BallSocketEvent, ChatSocketMessage } from "./socket.types";

const subscriptionSchema = z.object({
    matchId: z.string().trim().min(1),
    since: z.number().int().safe().nonnegative().default(0)
});
const chatSubscriptionSchema = z.object({ matchId: z.string().trim().min(1), since: z.number().int().safe().nonnegative().default(0) });

const ballFields = {
    id: true, matchId: true, inningsId: true, seq: true, overNumber: true, ballInOver: true,
    runsOffBat: true, wideRuns: true, noBallRuns: true, byeRuns: true, legByeRuns: true,
    penaltyRuns: true, extraRuns: true, totalRuns: true, isLegalDelivery: true, isWicket: true,
    wicketType: true, aiCommentary: true, createdAt: true
} as const;

type ReplayState = {
    matchId: string;
    replaying: boolean;
    watermark: number;
    buffered: Map<number, BallSocketEvent>;
};
type ChatReplayState = { matchId: string; replaying: boolean; watermark: number; buffered: Map<number, { matchId: string; seq: number; message: ChatSocketMessage }> };

let io: Server | undefined;
const replayStates = new Map<string, ReplayState>();
const subscriptionQueues = new Map<string, Promise<void>>();
const chatSubscriptionQueues = new Map<string, Promise<void>>();
const publicationQueues = new Map<string, Promise<void>>();
const lastPublishedSeq = new Map<string, number>();
const chatReplayStates = new Map<string, ChatReplayState>();
const chatPublicationQueues = new Map<string, Promise<void>>();
const lastPublishedChatSeq = new Map<string, number>();

function roomName(matchId: string): string {
    return `match:${matchId}`;
}

function emitToSocket(socket: Socket, event: BallSocketEvent): void {
    socket.emit("ball", event);
}

export async function publishChatMessage(payload: { matchId: string; message: ChatSocketMessage }): Promise<void> {
    if (!io) return;
    const previous = chatPublicationQueues.get(payload.matchId) ?? Promise.resolve();
    const current = previous.then(async () => {
        const last = lastPublishedChatSeq.get(payload.matchId) ?? 0;
        const rows = await prisma.chatMessage.findMany({ where: { matchId: payload.matchId, moderationStatus: "APPROVED", seq: { gt: last } }, orderBy: { seq: "asc" }, select: { ...({ id: true, matchId: true, userId: true, text: true, createdAt: true, seq: true } as const), user: { select: { name: true } } } });
        for (const row of rows) {
            if (row.seq === null) continue;
            const message = { id: row.id, matchId: row.matchId, userId: row.userId, text: row.text, createdAt: row.createdAt, seq: row.seq, name: row.user.name };
            const event = { type: "chat", matchId: payload.matchId, seq: row.seq, message };
            const room = io?.sockets.adapter.rooms.get(roomName(payload.matchId));
            if (room) for (const socketId of room) {
                const socket = io?.sockets.sockets.get(socketId);
                const state = chatReplayStates.get(socketId);
                if (!socket || state?.matchId !== payload.matchId) continue;
                if (row.seq <= state.watermark) continue;
                if (state.replaying) state.buffered.set(row.seq, event);
                else socket.emit("chat:message", event);
            }
            lastPublishedChatSeq.set(payload.matchId, row.seq);
        }
    }).catch((error) => console.error("Chat broadcast failed.", error instanceof Error ? error.message : "unknown error"));
    chatPublicationQueues.set(payload.matchId, current);
    void current.finally(() => { if (chatPublicationQueues.get(payload.matchId) === current) chatPublicationQueues.delete(payload.matchId); });
}

async function subscribeToChat(socket: Socket, payload: unknown): Promise<void> {
    if (!socket.connected) return;
    const parsed = chatSubscriptionSchema.safeParse(payload);
    if (!parsed.success) { socket.emit("chat:subscription_error", { error: "Invalid chat subscription." }); return; }
    const { matchId, since } = parsed.data;
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
    if (!socket.connected) return;
    if (!match) { socket.emit("chat:subscription_error", { error: "Match not found." }); return; }
    const old = chatReplayStates.get(socket.id);
    if (old) {
        chatReplayStates.delete(socket.id);
        if (replayStates.get(socket.id)?.matchId !== old.matchId) await socket.leave(roomName(old.matchId));
    }
    const state: ChatReplayState = { matchId, replaying: true, watermark: since, buffered: new Map() };
    chatReplayStates.set(socket.id, state);
    await socket.join(roomName(matchId));
    if (!socket.connected || chatReplayStates.get(socket.id) !== state) return;
    try {
        const max = await prisma.chatMessage.aggregate({ where: { matchId, moderationStatus: "APPROVED" }, _max: { seq: true } });
        state.watermark = max._max.seq ?? since;
        const rows = await prisma.chatMessage.findMany({ where: { matchId, moderationStatus: "APPROVED", seq: { gt: since, lte: state.watermark } }, orderBy: { seq: "asc" }, select: { id: true, matchId: true, userId: true, text: true, createdAt: true, seq: true, user: { select: { name: true } } } });
        for (const row of rows) {
            if (chatReplayStates.get(socket.id) !== state || row.seq === null) return;
            socket.emit("chat:message", { type: "chat", matchId, seq: row.seq, message: { id: row.id, matchId: row.matchId, userId: row.userId, text: row.text, createdAt: row.createdAt, seq: row.seq, name: row.user.name } });
        }
        if (chatReplayStates.get(socket.id) !== state) return;
        socket.emit("chat:replay_complete", { matchId, throughSeq: state.watermark });
        state.replaying = false;
        for (const event of [...state.buffered.values()].sort((a, b) => a.seq - b.seq)) if (event.seq > state.watermark) socket.emit("chat:message", event);
        state.buffered.clear();
    } catch {
        if (chatReplayStates.get(socket.id) === state) { chatReplayStates.delete(socket.id); if (socket.connected) socket.emit("chat:subscription_error", { error: "Unable to subscribe to chat." }); }
    }
}

async function subscribeToMatch(socket: Socket, payload: unknown): Promise<void> {
    if (!socket.connected) return;
    const parsed = subscriptionSchema.safeParse(payload);
    if (!parsed.success) {
        socket.emit("match:subscription_error", { error: "Invalid match subscription." });
        return;
    }

    const { matchId, since } = parsed.data;
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
    if (!socket.connected) return;
    if (!match) {
        socket.emit("match:subscription_error", { error: "Match not found." });
        return;
    }

    const previous = replayStates.get(socket.id);
    if (previous) {
        await socket.leave(roomName(previous.matchId));
        replayStates.delete(socket.id);
    }

    const state: ReplayState = { matchId, replaying: true, watermark: since, buffered: new Map() };
    replayStates.set(socket.id, state);
    await socket.join(roomName(matchId));
    if (!socket.connected) {
        replayStates.delete(socket.id);
        return;
    }

    try {
        const maxResult = await prisma.ball.aggregate({ where: { matchId }, _max: { seq: true } });
        state.watermark = maxResult._max.seq ?? since;
        const replay = await prisma.ball.findMany({
            where: { matchId, seq: { gt: since, lte: state.watermark } },
            orderBy: { seq: "asc" },
            select: ballFields
        });

        for (const ball of replay) {
            if (replayStates.get(socket.id) !== state) return;
            emitToSocket(socket, { type: "ball", matchId, seq: ball.seq, ball });
        }
        if (replayStates.get(socket.id) !== state) return;
        socket.emit("replay_complete", { matchId, throughSeq: state.watermark });
        state.replaying = false;
        for (const event of [...state.buffered.values()].sort((a, b) => a.seq - b.seq)) {
            if (event.seq > state.watermark) emitToSocket(socket, event);
        }
        state.buffered.clear();
    } catch {
        if (replayStates.get(socket.id) === state) {
            replayStates.delete(socket.id);
            if (socket.connected) {
                await socket.leave(roomName(matchId));
                socket.emit("match:subscription_error", { error: "Unable to subscribe to match." });
            }
        }
    }
}

async function publishOrdered(event: BallSocketEvent): Promise<void> {
    if (!io) return;
    const room = io.sockets.adapter.rooms.get(roomName(event.matchId));
    if (!room || room.size === 0) {
        lastPublishedSeq.delete(event.matchId);
        return;
    }
    const lastSeq = lastPublishedSeq.get(event.matchId) ?? 0;
    if (event.seq <= lastSeq) return;

    const committedBalls = await prisma.ball.findMany({
        where: { matchId: event.matchId, seq: { gt: lastSeq, lte: event.seq } },
        orderBy: { seq: "asc" },
        select: ballFields
    });
    for (const ball of committedBalls) {
        const ballEvent: BallSocketEvent = { type: "ball", matchId: event.matchId, seq: ball.seq, ball };
        const currentRoom = io.sockets.adapter.rooms.get(roomName(event.matchId));
        if (!currentRoom) {
            lastPublishedSeq.set(event.matchId, ball.seq);
            continue;
        }
        for (const socketId of currentRoom) {
            const socket = io.sockets.sockets.get(socketId);
            if (!socket) continue;
            const state = replayStates.get(socketId);
            if (state?.matchId === event.matchId) {
                if (ball.seq <= state.watermark) continue;
                if (state.replaying) {
                    state.buffered.set(ball.seq, ballEvent);
                } else {
                    emitToSocket(socket, ballEvent);
                }
            } else {
                emitToSocket(socket, ballEvent);
            }
        }
        lastPublishedSeq.set(event.matchId, ball.seq);
    }
}

export function publishBallEvent(event: BallSocketEvent): Promise<void> {
    const previous = publicationQueues.get(event.matchId) ?? Promise.resolve();
    const current = previous.then(() => publishOrdered(event));
    const settled = current.catch(() => undefined);
    publicationQueues.set(event.matchId, settled);
    void settled.then(() => {
        if (publicationQueues.get(event.matchId) === settled) {
            publicationQueues.delete(event.matchId);
        }
    });
    return settled;
}

export function attachSocketServer(httpServer: HttpServer): Server {
    io = new Server(httpServer, {
        cors: {
            origin: environment.WEB_ORIGIN,
            credentials: true
        }
    });

    io.use(async (socket, next) => {
        try {
            socket.data.user = await authenticateSocket(socket);
            next();
        } catch {
            next(new Error("Unauthorized"));
        }
    });

    io.on("connection", (socket) => {
        socket.on("match:subscribe", (payload: unknown) => {
            const previous = subscriptionQueues.get(socket.id) ?? Promise.resolve();
            const current = previous.then(() => subscribeToMatch(socket, payload));
            const settled = current.catch(() => {
                if (socket.connected) {
                    socket.emit("match:subscription_error", { error: "Unable to subscribe to match." });
                }
            });
            subscriptionQueues.set(socket.id, settled);
            void settled.then(() => {
                if (subscriptionQueues.get(socket.id) === settled) subscriptionQueues.delete(socket.id);
            });
        });
        socket.on("chat:subscribe", (payload: unknown) => {
            const previous = chatSubscriptionQueues.get(socket.id) ?? Promise.resolve();
            const current = previous.then(() => subscribeToChat(socket, payload));
            const settled = current.catch(() => {
                if (socket.connected) socket.emit("chat:subscription_error", { error: "Unable to subscribe to chat." });
            });
            chatSubscriptionQueues.set(socket.id, settled);
            void settled.then(() => {
                if (chatSubscriptionQueues.get(socket.id) === settled) chatSubscriptionQueues.delete(socket.id);
            });
        });
        socket.on("disconnect", () => {
            const state = replayStates.get(socket.id);
            replayStates.delete(socket.id);
            chatReplayStates.delete(socket.id);
            subscriptionQueues.delete(socket.id);
            chatSubscriptionQueues.delete(socket.id);
            if (state && !io?.sockets.adapter.rooms.get(roomName(state.matchId))) {
                lastPublishedSeq.delete(state.matchId);
            }
        });
    });

    return io;
}
