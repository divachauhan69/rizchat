import { Router } from "express";
import { createCallController } from "../controllers/callController.js";
import { createRequireCallingAuth } from "../middleware/authMiddleware.js";
import { callsHttpLimiter } from "../middleware/rateLimiter.js";
import type { CallService } from "../services/callService.js";
import type { CallingAuthAdapter } from "../types/auth.js";

export function createCallRoutes(deps: {
  authAdapter: CallingAuthAdapter;
  callService: CallService;
}) {
  const router = Router();
  const requireAuth = createRequireCallingAuth(deps.authAdapter);
  const controller = createCallController(deps.callService);

  router.use("/calls", callsHttpLimiter, requireAuth);
  router.get("/calls/ice-config", controller.getIceConfig);
  router.get("/calls/active", controller.getActiveCall);
  router.get("/calls/history", controller.getHistory);
  router.get("/calls/:callId", controller.getCallDetail);

  return router;
}
