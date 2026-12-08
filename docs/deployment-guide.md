# RizChat – Deployment Guide

Date: 2026-12-05

## 1. Prerequisites
- Node.js 20+ and npm
- MongoDB 6+ / 7+
- A MongoDB deployment reachable by the server (for example, MongoDB Atlas)

## 2. Environment Variables (`server/src/config.ts`)

| Variable | Default | Production Requirement |
|---|---|---|
| `PORT` | `4000` | Server HTTP/Socket.IO listening port |
| `NODE_ENV` | `development` | Set to `production` |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/cipherchat` | Authenticated MongoDB connection URI (TLS recommended) |
| `JWT_SECRET` | dev fallback | **Required `>= 32` characters** in production (enforced on startup) |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Exact public frontend origin, without a trailing slash |
| `GIPHY_API_KEY` | `""` | Optional API key for GIF search/trending |
| `TENOR_API_KEY` | `""` | Optional Tenor API key if `GIPHY_API_KEY` is unset |
| `MAX_UPLOAD_MB` | `15` | Max upload size in MB (`1`–`50`) |
| `UPLOAD_DIR` | `uploads` | Filesystem directory for uploaded attachments |
| `CALL_RING_TIMEOUT_MS` | `35000` | Optional incoming-call ring timeout (`5000`–`120000`) |
| `CALL_RECONNECT_GRACE_MS` | `15000` | Optional WebRTC reconnect grace period (`3000`–`60000`) |
| `STUN_URLS` | Public Google STUN servers | Optional comma-separated STUN URLs |
| `TURN_URLS` | `""` | Recommended for reliable calls across restrictive NATs; comma-separated TURN URLs |
| `TURN_SHARED_SECRET` | `""` | Optional Coturn REST API secret; used to issue short-lived per-user credentials |
| `TURN_TTL_SECONDS` | `600` | Optional lifetime for generated TURN credentials (`60`–`86400`) |

### Client Build Environment Variables (`client/src/lib/api.ts`)
- `VITE_API_URL` (defaults to `http://localhost:4000/api`)
- `VITE_SOCKET_URL` (defaults to `http://localhost:4000`)

## 3. Deploy the frontend to Vercel

The root `vercel.json` configures the client build. Import the repository in Vercel and set the project root directory to `client`; the Vercel build script builds the shared workspace before the client. Set these build environment variables:

- `VITE_API_URL=https://<render-service>.onrender.com/api`
- `VITE_SOCKET_URL=https://<render-service>.onrender.com`

Replace the example host with the Render service URL. Production auth cookies use `SameSite=None; Secure` to work across Vercel and Render, and state-changing HTTP and Socket.IO requests are restricted to the configured frontend origin. Browser privacy settings may still block third-party cookies; custom frontend and API domains under the same registered domain (for example, `chat.example.com` and `api.example.com`) are recommended for reliable sign-in.

## 4. Deploy the backend to Render

The root `render.yaml` defines the backend service and health check. Create a Blueprint from the repository, then set:

- `MONGODB_URI` to the authenticated MongoDB connection string. Restrict its network access to the Render service where possible.
- `CLIENT_ORIGIN` to the exact public frontend origin, for example `https://chat.example.com`.

The Blueprint generates `JWT_SECRET` and sets `NODE_ENV=production`. Render supplies `PORT`. The server allows one exact `CLIENT_ORIGIN`; preview URLs need their own matching backend configuration.

The application stores uploaded attachments on disk. Render's default filesystem is ephemeral, so attachments can be lost when the service restarts or redeploys. For persistent attachments, attach a persistent disk and set `UPLOAD_DIR` to a directory on its mount path, or configure persistent object storage.

## 5. Build & Start Commands
```bash
npm install
npm run build
```
The compiled Express + Socket.IO backend is started by the Render Blueprint with:
```bash
npm --workspace server run start
```
The Vercel build outputs the client to `client/dist/`. Both providers terminate TLS, which is required for production `Secure`, `httpOnly` session cookies.

## 6. Health & Pre-Demo Checklist
- `GET /api/health` returns `200 { ok: true, service: "rizchat-server" }`.
- `GET /api/calls/active` and the `/calling` Socket.IO namespace use the existing RizChat session cookie; no standalone calling accounts are enabled.
- Configure TURN for production if direct WebRTC connectivity is insufficient. `TURN_SHARED_SECRET` should match the TURN server's REST-auth secret and must never be exposed as a frontend variable.
- Ensure the configured `UPLOAD_DIR` exists and is writable if using persistent attachment storage.
- Configure firewall rules so only HTTP/HTTPS reaches the proxy and MongoDB is not exposed publicly.
