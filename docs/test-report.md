# Phase 13 test report

**Run date:** 2026-11-11 (local Windows development environment)  
**Scope:** Repository checks run during this handover. This is not a clinical validation or production deployment report.

## Results

| Check | Result | Detail |
|---|---|---|
| Backend automated tests | **PASS with one skip** | `npm test` in `server`: 78 tests, 77 passed, 1 skipped, 0 failed. Uses Node's test runner and Supertest; MongoDB-backed tests use the configured test setup. |
| Frontend automated tests | **PASS** | `npm test` in `client`: 4 test files, 19 tests passed. Includes persistent simulation/i18n locale checks, image-quality/offline-AI unit tests, language-switcher persistence, health-worker registration consent/duplicate gating, and all five avatar states plus secure-stream selection. |
| AI image service | **PASS** | `python -m pytest ai-image-service\tests -q`: 2 passed. Covers placeholder output and invalid image-reference rejection. |
| Backend ESLint | **PASS** | `npm run lint` in `server`. |
| Frontend ESLint | **PASS** | `npm run lint` in `client`. |
| Frontend production build | **PASS; warning** | `npm run build` in `client`. Vite reports a 984 KB main JavaScript chunk, above its 500 KB warning threshold. |
| Python dependency audit | **PASS** | `pip-audit` reports no known vulnerabilities after updating FastAPI, Starlette, and pytest pins in `ai-image-service/requirements.txt`. |
| Backend npm audit | **PASS** | No known vulnerabilities reported. |
| Frontend npm audit | **FAIL / remediation pending** | 6 advisories: 2 low and 4 moderate, in the PWA build dependency chain (`deepmerge`, `glob`, `minimatch`). `npm audit fix` requires a forced `vite-plugin-pwa` downgrade; it was not applied because that is a breaking change requiring compatibility work. |
| Prettier backend check | **PASS** | Previously reported server source/test files were formatted; `npm run format:check` now passes. |
| Prettier frontend check | **PASS** | Existing source files were formatted and six hashed service-worker artifacts are excluded; `npm run format:check` now passes. |
| OpenAPI YAML parse | **PASS; partial contract** | `docs/openapi.yaml` parses as YAML and contains 12 documented paths. It is explicitly a subset, not a complete OpenAPI contract or schema validation. |
| English/Telugu locale key parity | **PASS** | 1,221 matching translation keys were checked. |

The first run of the newly added avatar tests exposed a missing `jest-dom` matcher import and a mismatched expected class. The test harness was corrected; the final frontend run above passed. Formatting failures were also corrected, and both format checks now pass. No final automated test failures remain in the recorded suite results.

## Existing automated safety/security cases

The backend tests include coverage for:

- Authentication/session expiry and representative authorization and hospital-scope boundaries.
- Consent grant/withdrawal and consent-gated workflows; patient-token rejection on admin routes.
- Append-only consent/audit model behavior and auditing of denied access.
- District aggregation and suppression below five.
- Sync idempotency constraints and duplicate registration validation.
- Patient-ID substitution for an unassigned case, NoSQL operator rejection, image-signature/script upload rejection, short-lived signed-media URL expiry, and role restrictions.
- AI Doctor emergency responses with 112 in English/Telugu, AI identity disclosure, diagnosis/medicine request refusal, and response filtering.

These are focused tests, not proof that every endpoint/role combination or the complete Phase 11 penetration plan has been exhaustively tested. No external penetration test was run.

## Offline, end-to-end, and performance tests

| Requested scenario | Result |
|---|---|
| Offline AI response and safety behavior | Unit-tested in client tests. |
| Image-quality checks | Unit-tested for quality pass/fail conditions. |
| Offline registration and re-sync in a real browser | **Not run**; no browser E2E scenario is present. |
| Full ten-step guided demo and live-jury scenarios | **Not run**; no Playwright dependency, test harness, or live configured services were available. Simulator controls record demo events and do not themselves execute those failure workflows. |
| Language switching, registration consent gating, avatar state rendering | Component-tested in jsdom; not browser/device E2E tested. |
| Lighthouse PWA/performance/accessibility | **Not run**. |
| Throttled 3G / budget Android performance | **Not run**. |
| Cloud deployment, HTTPS certificate, managed storage, backup/restore drill | **Not run**. |

## Follow-up before release

1. Remediate the client PWA advisories without an unreviewed breaking downgrade; rerun audit, tests, and build.
2. Resolve formatting failures and keep generated build artifacts out of formatting checks.
3. Add a complete Playwright suite for the demo and offline re-sync scenarios, then run it against a disposable seeded environment.
4. Run Lighthouse on a production-served build under a throttled mobile profile and record measured scores/thresholds.
5. Complete OpenAPI coverage for every route, request/response schema, auth scope, and error response.
6. Provision evaluator credentials securely and deploy only after provider selection, approvals, and production security/clinical/privacy gates.

The Python tests passed with a Starlette deprecation warning recommending `httpx2` for `TestClient`; this should be reviewed before a future dependency upgrade.
