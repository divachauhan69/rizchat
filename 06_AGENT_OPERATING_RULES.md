# 06 — Agent Operating Rules

## Roles
### Codex: execution/orchestration owner
Codex owns project state, phase selection, task decomposition, tool invocation, testing, code review, Git checkpoints, acceptance decisions and final reporting. Codex is the source of truth for whether a phase passed.

### Antigravity: implementation worker
Antigravity receives one bounded phase/task prompt, inspects the repository, implements only that scope, runs relevant checks if available, and returns a structured report. It must not silently change architecture or skip tests.

## Required loop for every phase
1. Read `README.md`, this file, `05_PHASE_PLAN.md`, current phase prompt and `orchestration/phase-state.json`.
2. Inspect Git status and create a checkpoint commit or branch before edits. Never overwrite unrelated user changes.
3. Send the phase prompt to Antigravity through a verified callable integration.
4. Wait for completion and collect its report.
5. Inspect the diff independently. Do not trust a worker's claim that tests passed; rerun checks in Codex.
6. Run build, lint, typecheck and relevant tests.
7. Review security-sensitive changes, especially auth, authorization, sockets and Ghost claim logic.
8. If checks fail, send Antigravity a focused repair prompt with exact errors and constraints. Limit repair cycles to 3 per phase.
9. If still failing, record blocker, preserve work, and stop or move only to safe independent work.
10. Update phase state and append a concise report to `docs/agent-log.md`.
11. Commit only after acceptance. Then proceed to next phase.

## Worker completion report format
Antigravity must return:
```text
PHASE/TASK:
STATUS: complete | partial | blocked
SUMMARY:
FILES CREATED:
FILES MODIFIED:
COMMANDS RUN:
TEST RESULTS:
KNOWN ISSUES:
DECISIONS/ASSUMPTIONS:
NEXT RECOMMENDATION:
```

## No-fabrication rules
- Never claim Antigravity was called unless the bridge invocation actually happened and returned.
- Never invent CLI commands, MCP tool names, file paths, environment variables or test results.
- If the integration is not configured, stop and request setup. Do not simulate agent-to-agent communication.
- Do not let two agents edit the same worktree concurrently.
- Use one worker at a time unless isolated Git worktrees are deliberately configured.
- Do not bypass failing tests by deleting tests, weakening assertions or hiding errors.
- Do not mark incomplete features as complete.

## Safety and permissions
- Use workspace-scoped write access only.
- Do not use broad unrestricted permissions for overnight runs.
- Never read, print or transmit `.env`, credentials, browser profiles, SSH keys or auth files.
- Never run destructive commands (`rm -rf`, database drops, force pushes, hard resets) without explicit human approval.
- No deployment, purchases, external messages or production database actions.
- Ask for approval before installing global packages or changing machine-wide settings.
- Keep logs free of secrets and Ghost plaintext.

## Scope discipline
- Implement only the current phase.
- Do not add group chat, calls, uploads or other optional scope.
- Prefer simple maintainable code over abstractions for hypothetical future requirements.
- Preserve working features.
- Use existing package manager and conventions after inspecting the repo.

## Phase state
Update `orchestration/phase-state.json` with current phase, status, completed gates, blockers and last commit. Do not set `complete` until Codex independently verifies acceptance criteria.
