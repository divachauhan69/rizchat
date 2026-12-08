# Prompt — Phase 1: Foundation and Liquid Glass Design System

Read the project docs and inspect the existing code before editing. Implement Phase 1 only.

Requirements:
- Create/complete npm workspace with `client/` and `server/` using TypeScript.
- Client: React + Vite + Tailwind, routing, responsive app shell.
- Server: Express + TypeScript, health endpoint, centralized error handling.
- Implement original Apple-inspired Liquid Glass design tokens and reusable `GlassPanel` component, with blur fallback and accessible contrast.
- Create Login/Register placeholder screens and conversation-list/chat shell using mock data only; label mock data clearly.
- Add scripts that actually work: dev, build, lint, typecheck, test where configured.
- Add `.env.example`, `.gitignore`, root README setup section.
- Do not implement authentication, database models or Socket.IO yet.
- Do not add unrelated features or Apple trademarks/assets.

Acceptance:
1. Client and server both start.
2. Health endpoint returns success.
3. `npm run build`, `npm run typecheck`, and `npm run lint` pass (or report exact configured gaps).
4. UI renders at desktop and mobile widths.
5. No secrets committed.

Return files changed, commands run, test results, issues and screenshots/visual notes if available.
