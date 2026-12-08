import http from "node:http";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@rizchat-calling/shared";
import { allowedOrigins, env } from "./config/env.js";
import { createAuthRoutes } from "./routes/authRoutes.js";
import { createCallRoutes } from "./routes/callRoutes.js";
import { CallService, CallServiceError } from "./services/callService.js";
import { createStandaloneAuthAdapter } from "./services/standaloneAuthAdapter.js";
import { attachCallSignaling } from "./socket/signalingHandler.js";
import type { CallingAuthAdapter } from "./types/auth.js";

export function createCallingApp(options?: {
  authAdapter?: CallingAuthAdapter;
  enableStandaloneAuthRoutes?: boolean;
  ringTimeoutMs?: number;
  reconnectGraceMs?: number;
  socketNamespace?: string;
}) {
  const authAdapter = options?.authAdapter ?? createStandaloneAuthAdapter();
  const callService = new CallService(authAdapter, {
    ringTimeoutMs: options?.ringTimeoutMs ?? env.CALL_RING_TIMEOUT_MS,
    reconnectGraceMs: options?.reconnectGraceMs ?? env.CALL_RECONNECT_GRACE_MS,
  });

  const app = express();
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error("Not allowed by CORS"));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "cipherchat-calling-module" });
  });

  if (options?.enableStandaloneAuthRoutes !== false) {
    app.use("/api", createAuthRoutes(authAdapter));
  }
  app.use("/api", createCallRoutes({ authAdapter, callService }));

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof CallServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    if (err?.name === "ZodError") {
      return res.status(400).json({ error: "Invalid request parameters", issues: err.issues });
    }
    const status = typeof err?.status === "number" ? err.status : 500;
    const message = status >= 500 && env.NODE_ENV === "production" ? "Internal server error" : err?.message ?? "Request failed";
    return res.status(status).json({ error: message });
  });

  const httpServer = http.createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  const ns = options?.socketNamespace ?? env.SOCKET_NAMESPACE;
  const ioTarget = ns && ns !== "/" ? io.of(ns) : io;
  attachCallSignaling({ ioTarget, authAdapter, callService });

  return { app, httpServer, io, callService, authAdapter };
}
