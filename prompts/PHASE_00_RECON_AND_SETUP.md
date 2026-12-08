# Prompt — Phase 0: Reconnaissance and Setup

You are Antigravity, the implementation worker for RizChat. Codex is the execution/orchestration owner.

Read `README.md`, `01_PRODUCT_BRIEF.md`, `02_UI_DESIGN_SYSTEM.md`, `03_TECHNICAL_ARCHITECTURE.md`, `04_SECURITY_AND_PRIVACY.md`, `05_PHASE_PLAN.md`, and `06_AGENT_OPERATING_RULES.md`.

Task:
1. Inspect the current repository and report existing files, package manager, runtime versions, Git status and any existing implementation.
2. Inspect the environment for Node.js, npm, Git, Codex CLI and the installed Antigravity CLI/agent interface. Use documented help/version commands only.
3. Determine whether a real callable Antigravity task interface is available for Codex to invoke. Do not assume the IDE itself is callable. Do not invent command names or MCP tools.
4. If a callable interface is verified, document its exact invocation, input/output contract, timeout and smoke-test result in `.agent-bridge.local.md` (ensure this file is gitignored; no secrets).
5. If not verified, report `BLOCKED: ANTIGRAVITY_BRIDGE_NOT_CONFIGURED`. Do not claim delegation works.
6. Create or update a minimal repo skeleton only if the repo is empty and the bridge question has been answered. Do not begin product implementation in this phase.
7. Update `orchestration/phase-state.json` accurately.

Return the exact worker completion report format from `06_AGENT_OPERATING_RULES.md`. Do not start Phase 1.
