import { z } from "zod";

export const createInningsSchema = z.object({
    inningsNumber: z.number().int().min(1),
    battingTeam: z.string().trim().min(1),
    bowlingTeam: z.string().trim().min(1)
}).superRefine((value, context) => {
    if (value.battingTeam.toLowerCase() === value.bowlingTeam.toLowerCase()) {
        context.addIssue({ code: "custom", path: ["bowlingTeam"], message: "Teams must be different." });
    }
});

const wicketTypes = [
    "bowled", "caught", "caught_and_bowled", "lbw", "run_out", "stumped",
    "hit_wicket", "obstructing_the_field", "hit_the_ball_twice"
] as const;

export const recordBallSchema = z.object({
    overNumber: z.number().int().min(1),
    ballInOver: z.number().int().min(1),
    runsOffBat: z.number().int().min(0).default(0),
    wideRuns: z.number().int().min(0).default(0),
    noBallRuns: z.number().int().min(0).default(0),
    byeRuns: z.number().int().min(0).default(0),
    legByeRuns: z.number().int().min(0).default(0),
    penaltyRuns: z.number().int().min(0).default(0),
    isLegalDelivery: z.boolean().default(true),
    isWicket: z.boolean().default(false),
    wicketType: z.enum(wicketTypes).nullable().optional(),
    aiCommentary: z.string().trim().max(2000).nullable().optional()
});

export type RecordBallInput = z.infer<typeof recordBallSchema>;
