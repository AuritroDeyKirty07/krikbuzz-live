import type { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { recordBallSchema } from "../schemas/innings.schema";
import { calculateDelivery } from "../services/scoring.service";

const ballFields = {
    id: true, matchId: true, inningsId: true, seq: true, overNumber: true, ballInOver: true,
    runsOffBat: true, wideRuns: true, noBallRuns: true, byeRuns: true, legByeRuns: true,
    penaltyRuns: true, extraRuns: true, totalRuns: true, isLegalDelivery: true, isWicket: true,
    wicketType: true, aiCommentary: true, createdAt: true
} as const;

class DeliveryPositionError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "DeliveryPositionError";
    }
}

export async function recordBall(req: Request, res: Response): Promise<void> {
    const inningsId = req.params.inningsId;
    if (typeof inningsId !== "string") {
        res.status(400).json({ error: "Invalid innings id." });
        return;
    }
    const parsed = recordBallSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: "Invalid delivery input." });
        return;
    }

    let delivery;
    try {
        delivery = calculateDelivery(parsed.data);
    } catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : "Invalid delivery input." });
        return;
    }

    try {
        const result = await prisma.$transaction(async (transaction) => {
            const inningsReference = await transaction.innings.findUnique({
                where: { id: inningsId },
                select: { matchId: true }
            });
            if (!inningsReference) {
                return null;
            }

            await transaction.$queryRaw`SELECT id FROM "Match" WHERE id = ${inningsReference.matchId} FOR UPDATE`;
            const innings = await transaction.innings.findUnique({ where: { id: inningsId } });
            if (!innings) {
                return null;
            }
            const match = await transaction.match.findUnique({ where: { id: innings.matchId }, select: { status: true } });
            if (match?.status !== "LIVE" || innings.status !== "IN_PROGRESS") {
                throw new Error("LIFECYCLE_VIOLATION");
            }
            const previousBall = await transaction.ball.findFirst({
                where: { inningsId: innings.id },
                orderBy: { seq: "desc" },
                select: { overNumber: true, ballInOver: true }
            });
            if (!previousBall) {
                if (delivery.overNumber !== 1 || delivery.ballInOver !== 1) {
                    throw new DeliveryPositionError("The first delivery must be 1.1.");
                }
            } else {
                const legalBallsInOver = await transaction.ball.count({
                    where: { inningsId: innings.id, overNumber: previousBall.overNumber, isLegalDelivery: true }
                });
                if (delivery.overNumber === previousBall.overNumber) {
                    if (legalBallsInOver >= 6) {
                        throw new DeliveryPositionError("The over is complete; start the next over.");
                    }
                    if (delivery.ballInOver !== previousBall.ballInOver + 1) {
                        throw new DeliveryPositionError("Delivery position must follow the previous delivery.");
                    }
                } else if (delivery.overNumber === previousBall.overNumber + 1) {
                    if (legalBallsInOver !== 6 || delivery.ballInOver !== 1) {
                        throw new DeliveryPositionError("The next over must start after six legal deliveries at ball 1.");
                    }
                } else {
                    throw new DeliveryPositionError("Overs must progress sequentially.");
                }
            }
            const current = await transaction.ball.aggregate({
                where: { matchId: innings.matchId },
                _max: { seq: true }
            });
            const seq = (current._max.seq ?? 0) + 1;
            const { countsAsWicket, ...persistedDelivery } = delivery;
            const ball = await transaction.ball.create({
                data: {
                    matchId: innings.matchId,
                    inningsId: innings.id,
                    seq,
                    ...persistedDelivery
                },
                select: ballFields
            });
            const updatedInnings = await transaction.innings.update({
                where: { id: innings.id },
                data: {
                    totalRuns: { increment: delivery.totalRuns },
                    wickets: { increment: delivery.countsAsWicket ? 1 : 0 },
                    legalBalls: { increment: delivery.isLegalDelivery ? 1 : 0 }
                },
                select: { totalRuns: true, wickets: true, legalBalls: true }
            });
            return { ball, innings: updatedInnings };
        });

        if (!result) {
            res.status(404).json({ error: "Innings not found." });
            return;
        }
        res.status(201).json(result);
    } catch (error) {
        if (error instanceof Error && error.message === "LIFECYCLE_VIOLATION") {
            res.status(409).json({ error: "Balls cannot be recorded in the current lifecycle state." });
            return;
        }
        if (error instanceof DeliveryPositionError) {
            res.status(400).json({ error: error.message });
            return;
        }
        if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
            res.status(409).json({ error: "That delivery position already exists." });
            return;
        }
        console.error("Ball recording failed.", error);
        res.status(500).json({ error: "Unable to record delivery." });
    }
}

export async function listBalls(req: Request, res: Response): Promise<void> {
    const inningsId = req.params.inningsId;
    if (typeof inningsId !== "string") {
        res.status(400).json({ error: "Invalid innings id." });
        return;
    }
    const since = req.query.since === undefined ? 0 : Number(req.query.since);
    if (!Number.isInteger(since) || since < 0) {
        res.status(400).json({ error: "since must be a non-negative integer." });
        return;
    }
    try {
        const innings = await prisma.innings.findUnique({ where: { id: inningsId }, select: { id: true } });
        if (!innings) {
            res.status(404).json({ error: "Innings not found." });
            return;
        }
        const balls = await prisma.ball.findMany({
            where: { inningsId, seq: { gt: since } },
            orderBy: { seq: "asc" },
            select: ballFields
        });
        res.status(200).json({ balls });
    } catch (error) {
        console.error("Ball listing failed.", error);
        res.status(500).json({ error: "Unable to fetch deliveries." });
    }
}
