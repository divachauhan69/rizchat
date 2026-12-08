import "dotenv/config";
import { config as loadEnv } from "dotenv";
import { existsSync } from "node:fs";
import { basename, resolve } from "node:path";
import { z } from "zod";

if (basename(process.cwd()) === "server") {
  const rootEnvPath = resolve(process.cwd(), "../.env");
  if (existsSync(rootEnvPath)) loadEnv({ path: rootEnvPath });
}

const schema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().default("mongodb://127.0.0.1:27017/cipherchat"),
  JWT_SECRET: z.string().min(16).default("development-only-change-me-please"),
  CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
  GIPHY_API_KEY: z.string().optional().default(""),
  TENOR_API_KEY: z.string().optional().default(""),
  MAX_UPLOAD_MB: z.coerce.number().min(1).max(50).default(15),
  UPLOAD_DIR: z.string().default("uploads"),
});

export const config = schema.parse(process.env);
if (config.NODE_ENV === "production" && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error("JWT_SECRET must be at least 32 characters in production");
}
