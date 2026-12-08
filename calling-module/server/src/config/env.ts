import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().default("mongodb://127.0.0.1:27017/cipherchat_calling"),
  JWT_SECRET: z.string().min(16).default("standalone-calling-dev-secret-change-in-production-32chars"),
  CLIENT_ORIGIN: z.string().default("http://localhost:5174"),
  SOCKET_NAMESPACE: z.string().default("/"),

  CALL_RING_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(35000),
  CALL_RECONNECT_GRACE_MS: z.coerce.number().int().min(3000).max(60000).default(15000),
  CALL_INITIATE_RATE_MAX: z.coerce.number().int().min(3).max(200).default(20),

  STUN_URLS: z
    .string()
    .default("stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302"),
  TURN_URLS: z.string().optional().default(""),
  TURN_USERNAME: z.string().optional().default(""),
  TURN_CREDENTIAL: z.string().optional().default(""),
  TURN_SHARED_SECRET: z.string().optional().default(""),
  TURN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(600),
});

export const env = envSchema.parse(process.env);

if (env.NODE_ENV === "production" && env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters in production");
}

export const allowedOrigins = env.CLIENT_ORIGIN.split(",")
  .map((s) => s.trim())
  .filter(Boolean);
