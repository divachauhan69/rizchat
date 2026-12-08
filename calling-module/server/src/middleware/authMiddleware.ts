import type { NextFunction, Response } from "express";
import type { AuthedCallRequest, CallingAuthAdapter } from "../types/auth.js";

export function createRequireCallingAuth(authAdapter: CallingAuthAdapter) {
  return async (req: AuthedCallRequest, res: Response, next: NextFunction) => {
    try {
      const user = await authAdapter.verifyRequest(req);
      if (!user) {
        return res.status(401).json({ error: "Authentication required" });
      }
      req.callingUser = user;
      next();
    } catch {
      return res.status(401).json({ error: "Authentication required" });
    }
  };
}
