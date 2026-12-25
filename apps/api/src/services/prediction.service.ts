import type { PredictionBucketInput } from "../schemas/prediction.schema";

export type PredictionBucket = "BUCKET_0_5" | "BUCKET_6_10" | "BUCKET_11_PLUS";

export function bucketForRuns(runs: number): PredictionBucket {
    if (runs <= 5) return "BUCKET_0_5";
    if (runs <= 10) return "BUCKET_6_10";
    return "BUCKET_11_PLUS";
}

export function pointsForPrediction(predicted: PredictionBucket, actual: PredictionBucket): number {
    if (predicted === actual) return 10;
    const order: PredictionBucket[] = ["BUCKET_0_5", "BUCKET_6_10", "BUCKET_11_PLUS"];
    return Math.abs(order.indexOf(predicted) - order.indexOf(actual)) === 1 ? 3 : 0;
}

export function mapPredictionBucket(input: PredictionBucketInput): PredictionBucket {
    if (input === "0-5") return "BUCKET_0_5";
    if (input === "6-10") return "BUCKET_6_10";
    return "BUCKET_11_PLUS";
}
