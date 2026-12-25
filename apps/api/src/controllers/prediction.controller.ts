import type { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { submitPredictionSchema } from "../schemas/prediction.schema";
import { mapPredictionBucket, pointsForPrediction } from "../services/prediction.service";

export async function submitPrediction(req: Request, res: Response): Promise<void> {
    const matchId = req.params.matchId;
    if (typeof matchId !== "string") {
        res.status(400).json({ error: "Invalid match id." });
        return;
    }
    const parsed = submitPredictionSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: "Invalid prediction input." });
        return;
    }
    const userId = req.authenticatedUser?.id;
    if (!userId) {
        res.status(401).json({ error: "Unauthorized." });
        return;
    }

    try {
        const prediction = await prisma.$transaction(async (transaction) => {
            await transaction.$queryRaw`SELECT id FROM "Match" WHERE id = ${matchId} FOR UPDATE`;
            const match = await transaction.match.findUnique({ where: { id: matchId }, select: { status: true } });
            if (!match) return { notFound: true as const };
            if (match.status !== "LIVE") return { lifecycleViolation: true as const };
            const innings = await transaction.innings.findUnique({
                where: { matchId_inningsNumber: { matchId, inningsNumber: parsed.data.innings } },
                select: { id: true, status: true }
            });
            if (!innings) return { inningsNotFound: true as const };
            if (innings.status !== "IN_PROGRESS") return { lifecycleViolation: true as const };
            const started = await transaction.ball.findFirst({
                where: { inningsId: innings.id, overNumber: parsed.data.over },
                select: { id: true }
            });
            if (started) return { overStarted: true as const };
            return transaction.prediction.create({
                data: {
                    userId,
                    inningsId: innings.id,
                    overNumber: parsed.data.over,
                    bucket: mapPredictionBucket(parsed.data.bucket)
                },
                select: { id: true, userId: true, inningsId: true, overNumber: true, bucket: true, points: true, createdAt: true, updatedAt: true }
            });
        });
        if ("notFound" in prediction || "inningsNotFound" in prediction) {
            res.status(404).json({ error: "Match or innings not found." });
            return;
        }
        if ("lifecycleViolation" in prediction || "overStarted" in prediction) {
            res.status(409).json({ error: "Prediction cannot be submitted for this over." });
            return;
        }
        res.status(201).json({ prediction });
    } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
            res.status(409).json({ error: "A prediction already exists for this over." });
            return;
        }
        console.error("Prediction submission failed.", error);
        res.status(500).json({ error: "Unable to submit prediction." });
    }
}

export async function leaderboard(req: Request, res: Response): Promise<void> {
    const matchId = req.params.matchId;
    if (typeof matchId !== "string") {
        res.status(400).json({ error: "Invalid match id." });
        return;
    }
    try {
        const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
        if (!match) {
            res.status(404).json({ error: "Match not found." });
            return;
        }
        const totals = await prisma.prediction.groupBy({
            by: ["userId"],
            where: { innings: { matchId } },
            _sum: { points: true }
        });
        const users = await prisma.user.findMany({
            where: { id: { in: totals.map((entry) => entry.userId) } },
            select: { id: true, name: true }
        });
        const names = new Map(users.map((user) => [user.id, user.name]));
        const result = totals.map((entry) => ({
            userId: entry.userId,
            name: names.get(entry.userId) ?? "Unknown user",
            totalPoints: entry._sum.points ?? 0
        })).sort((a, b) => b.totalPoints - a.totalPoints || a.userId.localeCompare(b.userId));
        res.status(200).json({ leaderboard: result });
    } catch (error) {
        console.error("Leaderboard lookup failed.", error);
        res.status(500).json({ error: "Unable to fetch leaderboard." });
    }
}
