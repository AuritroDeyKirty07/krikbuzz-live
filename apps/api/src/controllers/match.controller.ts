import type { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { createMatchSchema } from "../schemas/match.schema";

const matchFields = {
    id: true,
    homeTeam: true,
    awayTeam: true,
    venue: true,
    status: true,
    startTime: true,
    createdAt: true
} as const;

export async function listMatches(_req: Request, res: Response): Promise<void> {
    try {
        const matches = await prisma.match.findMany({
            orderBy: { startTime: "asc" },
            select: matchFields
        });

        res.status(200).json({ matches });
    } catch (error) {
        console.error("Match listing failed.", error);
        res.status(500).json({ error: "Unable to fetch matches." });
    }
}

export async function createMatch(req: Request, res: Response): Promise<void> {
    const parsed = createMatchSchema.safeParse(req.body);

    if (!parsed.success) {
        res.status(400).json({ error: "Invalid match input." });
        return;
    }

    try {
        const match = await prisma.match.create({
            data: parsed.data,
            select: matchFields
        });

        res.status(201).json({ match });
    } catch (error) {
        console.error("Match creation failed.", error);
        res.status(500).json({ error: "Unable to create match." });
    }
}

export async function startMatch(req: Request, res: Response): Promise<void> {
    const matchId = req.params.matchId;
    if (typeof matchId !== "string") {
        res.status(400).json({ error: "Invalid match id." });
        return;
    }

    try {
        const match = await prisma.$transaction(async (transaction) => {
            await transaction.$queryRaw`SELECT id FROM "Match" WHERE id = ${matchId} FOR UPDATE`;
            const current = await transaction.match.findUnique({ where: { id: matchId } });
            if (!current) {
                return null;
            }
            if (current.status !== "UPCOMING") {
                return { invalidTransition: true as const };
            }
            return transaction.match.update({
                where: { id: matchId },
                data: { status: "LIVE" },
                select: matchFields
            });
        });

        if (!match) {
            res.status(404).json({ error: "Match not found." });
            return;
        }
        if ("invalidTransition" in match) {
            res.status(409).json({ error: "Match cannot be started from its current status." });
            return;
        }
        res.status(200).json({ match });
    } catch (error) {
        console.error("Match start failed.", error);
        res.status(500).json({ error: "Unable to start match." });
    }
}
