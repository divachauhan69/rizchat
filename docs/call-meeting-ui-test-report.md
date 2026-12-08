# Call Meeting UI Test Report

Validation date: 2026-12-08

## Automated checks

| Check | Result |
|---|---|
| Calling workspace tests (`npm test` from `calling-module`) | **PASS** — 32 tests: shared 1, server 9, client 22 |
| Repository typecheck (`npm run typecheck`) | **PASS** |
| Calling workspace production build (`npm run build` from `calling-module`) | **PASS** |
| `git diff --check` | **PASS** |

The production build reports Vite's large-chunk advisory (the main JavaScript chunk is approximately 702 kB minified). It does not fail the build.

## Responsive browser smoke check

The meeting CSS was checked in the integrated browser using the production call styles and a representative four-participant meeting shell. At each size, document width/height matched the viewport, and the header and toolbar had no horizontal overflow:

| Viewport | Toolbar mode | Result |
|---|---|---|
| 360 × 800 | Stacked | **PASS** |
| 390 × 844 | Stacked | **PASS** |
| 768 × 1024 | Horizontal | **PASS** |
| 1366 × 768 | Horizontal | **PASS** |
| 1440 × 900 | Horizontal | **PASS** |
| 844 × 390 (landscape) | Horizontal | **PASS** |

This was a CSS/layout smoke check, not an authenticated end-to-end meeting or a physical-device test. Real camera, microphone, speaker, network, and mobile screen-share behavior still depends on browser permissions and hardware.

## Separate root-suite observation

A separate root-level test attempt did not pass because `server/tests/integration.test.ts` reports a nested Vitest test-registration error and a timeout in its account/security suite. The standalone calling workspace suites above passed independently; the root-suite failures are outside the calling-module changes.
