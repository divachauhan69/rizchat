# Overnight Runbook — Codex + Antigravity

## Purpose
Run a controlled phase-by-phase implementation loop. This runbook is intentionally conservative: unattended execution must not guess how to invoke Antigravity.

## A. One-time setup (human)
1. Install and authenticate Codex CLI and Antigravity.
2. Open the same project folder in both tools.
3. Check the current official Antigravity CLI/agent docs and run its documented help command manually.
4. Determine whether your installed Antigravity exposes an agent task interface callable by script or an MCP server that Codex can call.
5. If MCP is the route, configure the exact supported server in Codex and verify with Codex's MCP listing/tool inspection. Antigravity's own MCP support does not automatically mean its IDE agent is itself exposed as an MCP server.
6. Record the verified invocation in a local, untracked `.agent-bridge.local.md` file. Include command, arguments, input format, output format, timeout and a harmless smoke-test result. Do not include secrets.
7. If no callable Antigravity agent interface exists, unattended delegation is not ready. Use manual prompt handoff or explicitly choose Codex-only implementation.

## B. Required bridge contract
The orchestration adapter must provide one operation:
`submit_task(prompt_file, working_directory, timeout) -> {status, report, changed_files}`

Requirements:
- invokes a real Antigravity agent interface;
- uses the same repository/worktree;
- returns only after task completion or explicit timeout;
- captures structured report;
- never exposes secrets;
- serializes tasks (one worker at a time);
- records invocation and exit status.
Do not create a fake bridge that merely writes prompt text into a file and claims Antigravity executed it.

## C. Recommended state machine
`READY → CODEX_INSPECT → ANTIGRAVITY_IMPLEMENT → CODEX_VERIFY → (REPAIR up to 3 times) → ACCEPTED → NEXT_PHASE`
Any missing bridge, unsafe action, critical test failure, ambiguous destructive change, or repeated failure → `BLOCKED` and stop.

## D. Codex non-interactive usage
Codex documents `codex exec` for scripted/non-interactive work. Start conservatively in workspace-write mode and keep the project directory as the working directory. Example shape (verify installed CLI flags with `codex exec --help`):
```powershell
codex exec --sandbox workspace-write -C "C:\path\to\RizChat" `
  "Read README.md and 06_AGENT_OPERATING_RULES.md. Perform Phase 0 only. Verify the Antigravity bridge. Do not invent an invocation. If no callable bridge exists, write a blocker report and stop."
```
Codex may be run with JSONL output for machine-readable events if supported by the installed version. Do not assume a particular flag combination without checking local help.

## E. Suggested overnight supervisor logic (pseudocode)
```text
for phase in phases 0..7:
    codex inspect repo, git status, current state
    if no verified Antigravity bridge:
        mark BLOCKED; stop
    codex writes bounded task prompt
    bridge.submit_task(prompt)
    codex independently reviews diff
    codex runs project checks
    while acceptance fails and repair_count < 3:
        codex writes exact repair prompt
        bridge.submit_task(repair_prompt)
        codex reruns checks
    if acceptance fails:
        mark BLOCKED; stop
    codex commits accepted phase and updates state
```

## F. Hard stops
Stop and wait for a human if:
- Antigravity bridge is missing/unavailable;
- an agent asks for broad machine access;
- secrets or personal data appear in logs;
- destructive database or Git action is proposed;
- a critical authorization or Ghost Mode race condition remains;
- dependency installation requires global/system changes;
- phase repair limit is reached;
- tests are skipped or manipulated.

## G. Practical recommendation
For a first overnight run, do not enable a fully autonomous 8-phase loop before proving the bridge. Run Phase 0, inspect its report, then run Phases 1–2. Once the handoff and verification loop is stable, allow later phases with the same gates.
