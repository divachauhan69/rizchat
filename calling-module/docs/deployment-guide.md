# Deployment Guide

## 1. Prerequisites
- Node.js 20+
- MongoDB 6+ / 7+ with authentication & TLS
- HTTPS reverse proxy (Nginx / Caddy / Cloudflare) — mandatory in production because browsers restrict `getUserMedia` to HTTPS origins (`localhost` exempt)
- Live TURN server (e.g., `coturn`) for mobile/enterprise NAT traversal

## 2. Production Build Steps
```bash
cd calling-module
npm install --omit=dev
npm run build
```

## 3. Starting Services
- Backend:
  ```bash
  NODE_ENV=production PORT=4100 JWT_SECRET="<32+ char secret>" npm --workspace @cipherchat-calling/server run start
  ```
- Frontend: Serve `calling-module/client/dist` via CDN or Nginx behind the same HTTPS domain/proxy as Socket.IO (`/socket.io/` Upgrade headers enabled).

## 4. Nginx WebSocket & Proxy Snippet
```nginx
location /socket.io/ {
  proxy_pass http://127.0.0.1:4100;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
}
```
