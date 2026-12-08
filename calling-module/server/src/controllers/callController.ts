import type { NextFunction, Response } from "express";
import { CALL_STATES } from "@rizchat-calling/shared";
import { z } from "zod";
import { CallService, CallServiceError } from "../services/callService.js";
import { buildIceConfigForUser } from "../services/iceConfigService.js";
import type { AuthedCallRequest } from "../types/auth.js";

const callIdSchema = z.string().uuid();

export function createCallController(callService: CallService) {
  return {
    getIceConfig: (req: AuthedCallRequest, res: Response) => {
      const cfg = buildIceConfigForUser(req.callingUser!.id);
      res.json(cfg);
    },

    getActiveCall: async (req: AuthedCallRequest, res: Response, next: NextFunction) => {
      try {
        const active = await callService.getActiveCallForUser(req.callingUser!.id);
        res.json({ call: active });
      } catch (err) {
        next(err);
      }
    },

    getHistory: async (req: AuthedCallRequest, res: Response, next: NextFunction) => {
      try {
        const query = z
          .object({
            page: z.coerce.number().int().min(1).default(1),
            limit: z.coerce.number().int().min(1).max(50).default(20),
            callType: z.enum(["AUDIO", "VIDEO"]).optional(),
            status: z.enum(CALL_STATES).optional(),
          })
          .parse(req.query);

        const data = await callService.getCallHistory({
          userId: req.callingUser!.id,
          page: query.page,
          limit: query.limit,
          callType: query.callType,
          status: query.status,
        });
        res.json(data);
      } catch (err) {
        next(err);
      }
    },

    getCallDetail: async (req: AuthedCallRequest, res: Response, next: NextFunction) => {
      try {
        const callId = callIdSchema.parse(req.params.callId);
        const call = await callService.getCallById(callId);
        if (!call) return res.status(404).json({ error: "Call not found" });

        const uid = req.callingUser!.id;
        if (!(call.participantHistory ?? call.participants ?? []).some((participant) => participant.id === uid)) {
          return res.status(403).json({ error: "Not authorized to view this call" });
        }
        res.json({ call });
      } catch (err) {
        if (err instanceof CallServiceError) {
          return res.status(err.statusCode).json({ error: err.message, code: err.code });
        }
        next(err);
      }
    },
  };
}
