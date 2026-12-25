import { z } from "zod";

export const createChatMessageSchema = z.object({
    text: z.string().trim().min(1).max(500)
}).strict();

export type CreateChatMessageInput = z.infer<typeof createChatMessageSchema>;

export const chatHistoryQuerySchema = z.object({
    limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(100)).default(50),
    after: z.string().min(1).optional(),
    afterSeq: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative()).optional()
}).strict();

export type ChatHistoryQuery = z.infer<typeof chatHistoryQuerySchema>;
