import "dotenv/config";
import { z } from "zod";

const EnvSchema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  ENABLE_DEMO_AUTH: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? process.env.NODE_ENV !== "production" : v === "true")),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  DATABASE_URL: z.string().optional().default(""),
  FIREBASE_PROJECT_ID: z.string().default("zekalab-demo"),
  FIRESTORE_EMULATOR_HOST: z.string().optional().default(""),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional().default(""),
  AI_MODE: z.enum(["mock", "live"]).default("mock"),
  LLM_PROVIDER: z.enum(["gemini", "openai"]).default("gemini"),
  GEMINI_API_KEY: z.string().optional().default(""),
  OPENAI_API_KEY: z.string().optional().default(""),
  N8N_WEBHOOK_SECRET: z.string().default("zekalab-dev-webhook-secret"),
  N8N_HITL_WEBHOOK_URL: z.string().optional().default(""),
  N8N_PUBLISH_WEBHOOK_URL: z.string().optional().default(""),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_GENERATE_MAX: z.coerce.number().int().positive().default(15),
  RATE_LIMIT_HINT_MAX: z.coerce.number().int().positive().default(40),
  RATE_LIMIT_SESSION_MAX: z.coerce.number().int().positive().default(30),
});

export const env = EnvSchema.parse(process.env);
