import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const environmentSchema = z.object({
    PORT: z.coerce.number().int().positive().default(5000),
    WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
    JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters long")
});

export const environment = environmentSchema.parse(process.env);
