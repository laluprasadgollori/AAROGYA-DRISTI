# Evaluator accounts and demo walkthrough

## Synthetic account identities

The seed job creates these synthetic role identities. It does not assign passwords; an evaluator cannot sign in using these addresses until an authorized administrator provisions each account. No default or shared password is included in source or documentation.

| Role | Seed email |
|---|---|
| Patient | `demo.patient@example.test` |
| Health worker | `demo.health-worker@example.test` |
| Doctor (medical officer) | `demo.doctor@example.test` |
| Navigator | `demo.navigator@example.test` |
| Hospital admin | `demo.hospital-admin@example.test` |
| District officer | `demo.district-officer@example.test` |
| Super admin | `demo.super-admin@example.test` |

Provision test credentials using an isolated, non-production process, unique random credentials, and required MFA where applicable. Do not reuse evaluator credentials in production. A bootstrap process for the first super administrator is not included in this repository; this is a deployment blocker.

## Ten-step guided demo

The super-admin Guided Demo page presents a ten-step checklist and records simulator selections as demo events. The simulator buttons do **not** execute the corresponding underlying failure or workflow. Use actual screens and synthetic seeded data for any end-to-end walkthrough; do not mark a feature as passed merely because a checklist item was clicked.

1. Sign in as a provisioned health worker, switch to Telugu, and review the simulation banner. Register only synthetic data and show the duplicate check and separately recorded consents.
2. Open oral capture; demonstrate image-quality feedback, recapture, and the spoken capture instruction. Use no real person's image.
3. Submit the image reference to the illustrative image service and show its `insufficient_image` output and limitations.
4. Sign in as the assigned doctor; review the screening and show that a signed clinician review is separate from AI output.
5. Demonstrate video-consent and appointment workflows only if the local service is configured; do not represent a mocked/unconfigured provider as a successful live call.
6. Use the hospital appointment desk to confirm/reschedule or record a simulated missed visit.
7. Record a diagnostic order and a clearly simulated report if the local synthetic fixture supports the scenario.
8. Show any clinician-entered simulated result as a signed clinician record, never as an AI conclusion.
9. Review navigator tasks and aggregate district indicators; confirm district output contains no patient identifiers and small cells are suppressed.
10. Attempt a prohibited role/resource action in a test environment, verify denial and its audit event, and show the English/Telugu switch and demo banner.

Only steps actually performed and verified in a configured environment should be reported as completed. There is no Playwright scenario validating this sequence at present.
