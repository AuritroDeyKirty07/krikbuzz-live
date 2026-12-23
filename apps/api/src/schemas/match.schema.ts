import { z } from "zod";

export const createMatchSchema = z.object({
    homeTeam: z.string().trim().min(1).max(100),
    awayTeam: z.string().trim().min(1).max(100),
    venue: z.string().trim().min(1).max(200),
    startTime: z.string().datetime({ offset: true }).transform((value) => new Date(value))
}).superRefine((match, context) => {
    if (match.homeTeam.toLowerCase() === match.awayTeam.toLowerCase()) {
        context.addIssue({
            code: "custom",
            path: ["awayTeam"],
            message: "Home and away teams must be different."
        });
    }
});
