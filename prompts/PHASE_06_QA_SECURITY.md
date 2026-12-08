# Prompt — Phase 6: QA, Security Review and Repair

Do not add features. Review the entire repository against all project docs.

1. Run install/build/typecheck/lint/test commands that actually exist.
2. Review auth, cookie/CORS configuration, HTTP authorization, socket authentication, conversation membership and Ghost atomic claim.
3. Check that no secrets, `.env`, tokens, Ghost plaintext or personal test data are committed/logged.
4. Add/fix tests for the security cases in `04_SECURITY_AND_PRIVACY.md`.
5. Inspect race conditions, duplicate messages, socket reconnection and pagination edge cases.
6. Fix only confirmed issues. Do not delete or weaken tests to obtain a green run.
7. Produce a prioritized report: Critical / High / Medium / Low.
8. If a critical authorization or Ghost retrieval flaw cannot be fixed confidently, mark the phase blocked and explain it.

Codex will independently rerun all checks and review the diff. Return exact worker report.
