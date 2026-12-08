# Environment Setup & STUN/TURN Configuration

## 1. Environment Variables (`.env.example`)

| Variable | Side | Default | Purpose |
|---|---|---|---|
| `PORT` | Server | `4100` | HTTP + Socket.IO server port |
| `NODE_ENV` | Server | `development` | Enables `Secure` cookies & strict secret check in `production` |
| `MONGODB_URI` | Server | `mongodb://127.0.0.1:27017/cipherchat_calling` | MongoDB database for call history & demo users |
| `TEST_MONGODB_URI` | Tests | `mongodb://127.0.0.1:27017/cipherchat_calling_test` | Isolated MongoDB DB for automated Vitest/Playwright runs |
| `JWT_SECRET` | Server | dev fallback | Signing key (`>=32` chars required when `NODE_ENV=production`) |
| `CLIENT_ORIGIN` | Server | `http://localhost:5174` | Comma-separated CORS origin allowlist |
| `SOCKET_NAMESPACE` | Server | `/` | Default namespace (`/` standalone, `/calling` when integrated) |
| `CALL_RING_TIMEOUT_MS` | Server | `35000` | Ring duration before marking unanswered calls `MISSED` |
| `CALL_RECONNECT_GRACE_MS` | Server | `15000` | Grace window for disconnected peers before marking `FAILED` |
| `CALL_INITIATE_RATE_MAX` | Server | `20` | Max outgoing call initiations per user per minute |
| `STUN_URLS` | Server | Google STUN URLs | Comma-separated STUN URLs |
| `TURN_URLS` | Server | `""` | Comma-separated `turn:` / `turns:` server URIs |
| `TURN_USERNAME` / `TURN_CREDENTIAL` | Server | `""` | Optional static TURN credentials (not recommended over HMAC) |
| `TURN_SHARED_SECRET` | Server | `""` | **Recommended**: Coturn `static-auth-secret` for ephemeral HMAC credentials |
| `TURN_TTL_SECONDS` | Server | `600` | Ephemeral TURN credential lifetime (seconds) |
| `VITE_CALL_API_URL` | Client | `http://localhost:4100/api` | Calling REST API URL |
| `VITE_CALL_SOCKET_URL` | Client | `http://localhost:4100` | Calling Socket.IO server URL |
| `VITE_CALL_SOCKET_NAMESPACE` | Client | `/` | Socket.IO namespace (`/` standalone, `/calling` integrated) |

## 2. Coturn TURN Server Configuration Example (`/etc/turnserver.conf`)
For users behind symmetric NATs or strict corporate firewalls where STUN P2P hole-punching fails:
```ini
listening-port=3478
tls-listening-port=5349
fingerprint
use-auth-secret
static-auth-secret=<SAME_VALUE_AS_TURN_SHARED_SECRET>
realm=turn.example.com
total-quota=100
bps-capacity=0
stale-nonce
no-multicast-peers
```
Then set in Calling `.env`:
```env
TURN_URLS=turn:turn.example.com:3478?transport=udp,turn:turn.example.com:3478?transport=tcp,turns:turn.example.com:5349?transport=tcp
TURN_SHARED_SECRET=<SAME_VALUE_AS_TURN_SHARED_SECRET>
TURN_TTL_SECONDS=600
```
