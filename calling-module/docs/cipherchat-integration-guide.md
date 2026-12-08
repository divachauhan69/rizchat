# CipherChat Integration Guide

This guide explains step-by-step how to mount the standalone Audio & Video Calling Module into **CipherChat** without rewriting calling logic, duplicating auth, or coupling schemas.

---

## Integration Architecture Summary

1. **Backend Integration** (`cipherchat/server`):
   - Implement `CallingAuthAdapter` (~25 lines) wrapping CipherChat's `verifySessionToken`, `req.cookies.cipherchat_token`, and `UserModel`.
   - Mount `createCallRoutes({ authAdapter, callService })` onto CipherChat's Express `app` at `/api`.
   - Attach `attachCallSignaling({ ioTarget: io.of("/calling"), authAdapter, callService })` onto CipherChat's existing Socket.IO `Server` under a dedicated `/calling` namespace so CipherChat's root chat events never collide.
2. **Frontend Integration** (`cipherchat/client`):
   - Wrap the authenticated `<ChatApp />` with `<CallingProvider authAdapter={...}>`.
   - In `ChatPane.tsx`'s header (for 1-on-1 conversations), read `const { startAudioCall, startVideoCall, callState } = useCalling()` and wire Audio/Video call buttons cleanly.

---

## Step 1: Backend Auth Adapter & Mount (`server/`)

Create a thin adapter file inside CipherChat (e.g., `server/src/callingAdapter.ts`):

```ts
import type { Request } from "express";
import type { CallParticipantProfile } from "@cipherchat-calling/shared";
import type { CallingAuthAdapter } from "../calling-module/server/src/types/auth.js";
import { verifySessionToken } from "./auth.js";
import { UserModel } from "./models.js";

function parseCookie(header: string | undefined, key: string): string | undefined {
  return header
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(`${key}=`))
    ?.slice(key.length + 1);
}

export const cipherChatCallingAuthAdapter: CallingAuthAdapter = {
  async verifyRequest(req: Request) {
    const token =
      req.cookies?.rizchat_token ??
      req.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (!token) return null;
    const verified = await verifySessionToken(token);
    if (!verified) return null;
    return this.getParticipantProfile(verified.userId);
  },

  async verifySocketHandshake({ token, cookieHeader }) {
    const resolved = token || parseCookie(cookieHeader, "rizchat_token");
    if (!resolved) return null;
    const verified = await verifySessionToken(resolved);
    if (!verified) return null;
    return this.getParticipantProfile(verified.userId);
  },

  async getParticipantProfile(userId: string): Promise<CallParticipantProfile | null> {
    const u = await UserModel.findById(userId).select("username avatar").lean();
    if (!u) return null;
    return {
      id: String(u._id),
      displayName: u.username,
      avatarUrl: u.avatar ?? null,
    };
  },
};
```

Then mount Calling Routes & `/calling` Socket.IO namespace inside CipherChat's `server/src/index.ts`:

```ts
import { CallService } from "../calling-module/server/src/services/callService.js";
import { createCallRoutes } from "../calling-module/server/src/routes/callRoutes.js";
import { attachCallSignaling } from "../calling-module/server/src/socket/signalingHandler.js";
import { cipherChatCallingAuthAdapter } from "./callingAdapter.js";

const callService = new CallService(cipherChatCallingAuthAdapter, {
  ringTimeoutMs: Number(process.env.CALL_RING_TIMEOUT_MS ?? 35000),
  reconnectGraceMs: Number(process.env.CALL_RECONNECT_GRACE_MS ?? 15000),
});

// Register /api/calls/* REST routes (ice-config, active, history, :callId)
app.use("/api", createCallRoutes({ authAdapter: cipherChatCallingAuthAdapter, callService }));

// Mount calling signalling cleanly on dedicated "/calling" namespace
attachCallSignaling({
  ioTarget: io.of("/calling"),
  authAdapter: cipherChatCallingAuthAdapter,
  callService,
});
```

*Note: Disable `enableStandaloneAuthRoutes` completely in CipherChat since CipherChat handles registration/login itself.*

---

## Step 2: Frontend Provider Mount (`client/src/main.tsx`)

Wrap `<ChatApp />` (once `user` is authenticated) with `<CallingProvider>`:

```tsx
import { CallingProvider } from "../../calling-module/client/src/contexts/CallContext";
import { apiBaseUrl, socketUrl } from "./lib/api";

// Inside App when `user` is present:
<CallingProvider
  authAdapter={{
    user: {
      id: user.id,
      displayName: user.username,
      avatarUrl: user.avatar ?? null,
    },
    apiBaseUrl,
    socketUrl,
    socketNamespace: "/calling",
    withCredentials: true,
    onAuthError: () => setUser(null),
  }}
>
  <ChatApp user={user} onLogout={() => setUser(null)} />
</CallingProvider>
```

---

## Step 3: Trigger Calls from `ChatPane.tsx` Header

Inside CipherChat's `ChatPane` (for 1-to-1 chats where `isGroup === false`):

```tsx
import { Phone, Video } from "lucide-react";
import { useCalling } from "../../calling-module/client/src/contexts/CallContext";

const { startAudioCall, startVideoCall, callState } = useCalling();
const inCall = callState !== "IDLE";

const targetUser = {
  id: other.id,
  displayName: other.username,
  avatarUrl: other.avatar ?? null,
};

// In ChatPane <header> actions:
{!isGroup && (
  <>
    <button
      type="button"
      disabled={inCall}
      aria-label={`Audio call ${other.username}`}
      onClick={() => void startAudioCall(targetUser)}
    >
      <Phone className="w-[18px] h-[18px]" />
    </button>
    <button
      type="button"
      disabled={inCall}
      aria-label={`Video call ${other.username}`}
      onClick={() => void startVideoCall(targetUser)}
    >
      <Video className="w-[18px] h-[18px]" />
    </button>
  </>
)}
```

---

## Step 4: Global Incoming Calls, Call History & Cleanup
- **Incoming Call Alerts Globally**: Because `<CallingProvider>` wraps `<ChatApp />`, incoming calls from any CipherChat contact render `<IncomingCallModal>` immediately regardless of which conversation is open!
- **Call History**: Render `<CallHistoryView />` from CipherChat's navigation or Settings/Calls drawer — `apiService.getCallHistory({ page, limit })` automatically uses the same host `authAdapter`.
- **STUN / TURN Configuration**: Add `STUN_URLS`, `TURN_URLS`, `TURN_SHARED_SECRET`, `TURN_TTL_SECONDS` to CipherChat's server `.env`.
- **Unmount Cleanup**: When CipherChat logs out (`user` becomes `null`), `<CallingProvider>` unmounts -> React cleanup invokes `manager.destroy()` -> stops any active tracks, closes `RTCPeerConnection`, and disconnects only the `/calling` namespace socket.

---

## Optional: Synchronizing Call State Back to CipherChat
Use `const { callState, activeCall } = useCalling()` in CipherChat's UI to show an in-call banner, pause notification chimes during calls, or display missed-call toast indicators cleanly.
