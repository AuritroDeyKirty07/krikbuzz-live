import type { RecordBallInput } from "../schemas/innings.schema";

export type CalculatedDelivery = RecordBallInput & {
    extraRuns: number;
    totalRuns: number;
    countsAsWicket: boolean;
};

export function calculateDelivery(input: RecordBallInput): CalculatedDelivery {
    const extras = [input.wideRuns, input.noBallRuns, input.byeRuns, input.legByeRuns, input.penaltyRuns];
    const extraRuns = extras.reduce((sum, value) => sum + value, 0);

    if (input.wideRuns > 0 && (input.noBallRuns > 0 || input.byeRuns > 0 || input.legByeRuns > 0)) {
        throw new Error("Invalid extra combination.");
    }
    if (input.noBallRuns > 0 && input.noBallRuns !== 1) {
        throw new Error("noBallRuns must be 1 when present.");
    }
    if (input.wideRuns > 0 && input.isLegalDelivery) {
        throw new Error("Wides cannot be legal deliveries.");
    }
    if (input.noBallRuns > 0 && input.isLegalDelivery) {
        throw new Error("No-balls cannot be legal deliveries.");
    }
    if (!input.isLegalDelivery && input.wideRuns === 0 && input.noBallRuns === 0) {
        throw new Error("Illegal deliveries must be wides or no-balls.");
    }
    if (input.isWicket && !input.wicketType) {
        throw new Error("A wicket type is required for a wicket.");
    }
    if (!input.isWicket && input.wicketType) {
        throw new Error("A wicket type requires isWicket.");
    }
    if (input.isWicket && input.wideRuns > 0 && !["run_out", "stumped", "hit_wicket", "obstructing_the_field"].includes(input.wicketType ?? "")) {
        throw new Error("That wicket type is not valid on a wide.");
    }
    if (input.isWicket && input.noBallRuns > 0 && !["run_out", "obstructing_the_field", "hit_the_ball_twice"].includes(input.wicketType ?? "")) {
        throw new Error("That wicket type is not valid on a no-ball.");
    }

    return {
        ...input,
        extraRuns,
        totalRuns: input.runsOffBat + extraRuns,
        countsAsWicket: input.isWicket
    };
}
