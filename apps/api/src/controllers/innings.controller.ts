import type { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { createInningsSchema } from "../schemas/innings.schema";

const inningsFields = {
    id: true, matchId: true, inningsNumber: true, battingTeam: true, bowlingTeam: true, status: true,
    totalRuns: true, wickets: true, legalBalls: true, createdAt: true, updatedAt: true
} as const;

export async function createInnings(req: Request, res: Response): Promise<void> {
    const matchId = req.params.matchId;
    if (typeof matchId !== "string") {
        res.status(400).json({ error: "Invalid match id." });
        return;
    }
    const parsed = createInningsSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: "Invalid innings input." });
        return;
    }

    try {
        const innings = await prisma.$transaction(async (transaction) => {
            await transaction.$queryRaw`SELECT id FROM "Match" WHERE id = ${matchId} FOR UPDATE`;
            const match = await transaction.match.findUnique({ where: { id: matchId } });
            if (!match) {
                return { notFound: true as const };
            }
            if (match.status === "COMPLETED") {
                return { lifecycleViolation: true as const };
            }
            const normalize = (team: string) => team.trim().toLocaleLowerCase();
            const batting = normalize(parsed.data.battingTeam);
            const bowling = normalize(parsed.data.bowlingTeam);
            const home = normalize(match.homeTeam);
            const away = normalize(match.awayTeam);
            if (!((batting === home && bowling === away) || (batting === away && bowling === home))) {
                return { teamsInvalid: true as const };
            }
            return transaction.innings.create({
                data: {
                    matchId,
                    inningsNumber: parsed.data.inningsNumber,
                    battingTeam: batting === home ? match.homeTeam : match.awayTeam,
                    bowlingTeam: bowling === home ? match.homeTeam : match.awayTeam
                },
                select: inningsFields
            });
        });
        if ("notFound" in innings) {
            res.status(404).json({ error: "Match not found." });
            return;
        }
        if ("lifecycleViolation" in innings) {
            res.status(409).json({ error: "Innings cannot be created for a completed match." });
            return;
        }
        if ("teamsInvalid" in innings) {
            res.status(400).json({ error: "Innings teams must match the match teams." });
            return;
        }
        res.status(201).json({ innings });
    } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
            res.status(409).json({ error: "That innings already exists." });
            return;
        }
        if (typeof error === "object" && error !== null && "code" in error && error.code === "P2003") {
            res.status(404).json({ error: "Match not found." });
            return;
        }
        console.error("Innings creation failed.", error);
        res.status(500).json({ error: "Unable to create innings." });
    }
}

export async function completeInnings(req: Request, res: Response): Promise<void> {
    const inningsId = req.params.inningsId;
    if (typeof inningsId !== "string") {
        res.status(400).json({ error: "Invalid innings id." });
        return;
    }
    try {
        const result = await prisma.$transaction(async (transaction) => {
            const inningsReference = await transaction.innings.findUnique({
                where: { id: inningsId },
                select: { matchId: true }
            });
            if (!inningsReference) return null;
            await transaction.$queryRaw`SELECT id FROM "Match" WHERE id = ${inningsReference.matchId} FOR UPDATE`;
            const innings = await transaction.innings.findUnique({ where: { id: inningsId } });
            if (!innings) return null;
            const match = await transaction.match.findUnique({ where: { id: innings.matchId } });
            if (!match) return null;
            if (match.status !== "LIVE" || innings.status !== "IN_PROGRESS") {
                return { invalidTransition: true as const };
            }
            return transaction.innings.update({
                where: { id: innings.id },
                data: { status: "COMPLETED" },
                select: inningsFields
            });
        });
        if (!result) {
            res.status(404).json({ error: "Innings not found." });
            return;
        }
        if ("invalidTransition" in result) {
            res.status(409).json({ error: "Innings cannot be completed in its current lifecycle state." });
            return;
        }
        res.status(200).json({ innings: result });
    } catch (error) {
        console.error("Innings completion failed.", error);
        res.status(500).json({ error: "Unable to complete innings." });
    }
}
