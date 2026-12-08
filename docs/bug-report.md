# RizChat – Bug Report & Resolution Log

Date: 2026-12-05

## Issues Discovered & Fixed During Testing

| ID | Area | Issue Found | Root Cause | Resolution | Verification |
|---|---|---|---|---|---|
| **BUG-01** | Backend (`server/src/routes/account.ts`) | `parseObjectId` undefined during `tsc --noEmit` in new `account.ts` router | Extracted account routes lacked the helper defined in `server/src/index.ts` | Added `parseObjectId` Zod helper in `server/src/routes/account.ts` | `npm run typecheck` passed cleanly across all 3 workspaces |
| **BUG-02** | Frontend (`client/src/components/InfoPanel.tsx`) | Blocked status toggle read `res.data.users` instead of `res.data.blockedUsers` | API `/api/users/blocked` returns `{ blockedUsers }` while initial `InfoPanel` effect read `.users` | Updated `InfoPanel.tsx` to read `res.data.blockedUsers ?? []` | Verified in `npm run typecheck` and E2E suite |
| **BUG-03** | Frontend (`client/src/main.tsx`) | Race condition on sign-out caused in-flight `loadMessages().then(() => POST /read)` to fire after cookie clearance and log a `401` console error | `logout` / `deleteAccount` cleared session before `useEffect` read-receipt promise resolved | Added `cancelled` cleanup in `loadMessages` `useEffect`, `signedOutRef`, and socket disconnect prior to logout request | `e2e/redesign-qa.spec.ts` passed with zero `consoleErrors`, `pageErrors`, and `serverErrors` |
| **BUG-04** | Backend Test Alignment (`server/tests/integration.test.ts`) | Legacy `Test Suite E` expected `400` on Group Ghost Mode and `403` on non-member claim | Group Ghost Mode (`per-recipient`) was intentionally implemented, and `/api/ghost/:id/claim` uniformly returns `410` to avoid existence oracle leakage | Updated `Test Suite E` to verify Group Ghost creation (`201`) + uniform `410` rejection for non-members; verified multi-recipient independence in `Suite I` | All 11 backend tests passed (`npm run test`) |

## Residual Risk / Known Limitations
- Development tokens (`devVerificationToken`, `devResetToken`) are returned in API JSON only when `NODE_ENV !== "production"`; production deployments must connect an SMTP/email provider so reset and verification emails are dispatched externally.
- E2EE (`Signal/X3DH`) and encrypted cloud backups are `NOT_IMPLEMENTED` in this release.
