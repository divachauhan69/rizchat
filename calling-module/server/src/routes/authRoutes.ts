import { Router } from "express";
import { createAuthController } from "../controllers/authController.js";
import { createRequireCallingAuth } from "../middleware/authMiddleware.js";
import { authHttpLimiter } from "../middleware/rateLimiter.js";
import type { CallingAuthAdapter } from "../types/auth.js";

export function createAuthRoutes(authAdapter: CallingAuthAdapter) {
  const router = Router();
  const controller = createAuthController();
  const requireAuth = createRequireCallingAuth(authAdapter);

  router.post("/auth/register", authHttpLimiter, controller.register);
  router.post("/auth/login", authHttpLimiter, controller.login);
  router.post("/auth/logout", controller.logout);
  router.get("/auth/me", requireAuth, controller.me);
  router.get("/users", requireAuth, controller.listUsers);

  return router;
}
