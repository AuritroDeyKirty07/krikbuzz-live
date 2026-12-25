import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const environmentSchema = z.object({
    PORT: z.coerce.number().int().positive().default(5000),
    WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
    JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters long"),
    GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required"),
    GEMINI_MODEL: z.string().min(1, "GEMINI_MODEL is required"),
    REDIS_URL: z.string().url("REDIS_URL must be a valid URL")
});

export const environment = environmentSchema.parse(process.env);
