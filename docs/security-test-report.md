# Security test report

| ID | Test | Status | Evidence |
|---|---|---|---|
| S-001 | Unauthenticated protected API | PASS | Auth middleware and live protected-route checks |
| S-002 | Conversation membership on history/send/socket join | PASS | Non-member history returned 403; source checks all paths |
| S-003 | Group participant validation | PASS | Duplicate, creator-duplicate, and invalid-id cases returned 400 |
| S-004 | Ghost plaintext before claim | PASS | `safeMessage` exposes metadata only; live response had no body |
| S-005 | Ghost recipient authorization | PASS | Claim requires exact recipient and available status |
| S-006 | Ghost one-time claim | PASS | Atomic conditional update; repeat claim returned 410 |
| S-007 | Ghost expiry enforcement | PASS | Claim checks `expiresAt > now`; TTL is cleanup only |
| S-008 | Concurrent claim | NOT_TESTED | Atomic predicate exists, but simultaneous live requests were not run |
| S-009 | E2EE/screenshot prevention claims | PASS | Neither unsupported claim is made |

Remaining risks: no CSRF token, no end-to-end encryption, and no reliable screenshot/recording prevention.
