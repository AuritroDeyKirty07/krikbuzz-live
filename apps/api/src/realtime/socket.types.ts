export type BallSocketEvent = {
    type: "ball";
    matchId: string;
    seq: number;
    ball: unknown;
};

export type ChatSocketMessage = {
    id: string;
    matchId: string;
    userId: string;
    name: string;
    text: string;
    createdAt: Date;
    seq: number | null;
};
