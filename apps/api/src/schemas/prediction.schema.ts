import { z } from "zod";

export const submitPredictionSchema = z.object({
    innings: z.number().int().min(1),
    over: z.number().int().min(1),
    bucket: z.enum(["0-5", "6-10", "11+"])
});

export type PredictionBucketInput = z.infer<typeof submitPredictionSchema>["bucket"];

export const predictionBucketMap = {
    "0-5": "BUCKET_0_5",
    "6-10": "BUCKET_6_10",
    "11+": "BUCKET_11_PLUS"
} as const;
