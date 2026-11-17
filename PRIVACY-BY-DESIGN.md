# Privacy by design

## Status and scope

Aarogya Drishti is a synthetic-data simulation, not a clinical system and not a DPDP compliance certification. Do not enter real patient information. This document describes the current implementation and its operational limitations.

Real-patient use requires health-authority authorisation, approved clinical protocols, ethics review, a documented lawful basis and notices, and an independent security and privacy review. It also requires approved contracts and safeguards for every hosting, messaging, AI, and video provider.

## Data inventory and purposes

| Data                   | Examples                                                                  | Purpose                                                        | Current storage / controls                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and contact   | Name, phone, age/DOB, village, user email                                 | Registration, identity matching, contact and care coordination | MongoDB. Access is role- and relationship-scoped. Patient core fields are not yet application-level field-encrypted; use synthetic data only.                                 |
| Clinical and screening | Exposure, symptoms, screening findings, clinician notes, investigations   | Care workflow simulation and longitudinal record               | MongoDB; route-level role and care-scope checks; access and edits are audited.                                                                                                |
| Consent                | Type, status, language, text version, recorder and timestamp              | Record, enforce and demonstrate permission                     | Append-only consent events. Latest event controls imaging and teleconsultation access.                                                                                        |
| Images and reports     | Oral photographs, report PDFs/images                                      | Simulated clinical review                                      | Local adapter encrypts objects with AES-256-GCM; signed media links expire within five minutes. Production requires managed encrypted object storage and tested key rotation. |
| Authentication         | Password hashes, MFA secrets, refresh-session metadata, IP and user agent | Authentication, account protection and session management      | Password hashes and MFA secrets are protected; sessions have idle and expiry limits. Role/hospital changes revoke active sessions.                                            |
| Security audit         | Actor, role, action, resource, IP, user agent, result and time            | Accountability, investigations and patient access history      | Append-only audit records; exports are audit-logged and capped at 50 records. Audit evidence is not automatically purged.                                                     |
| Privacy requests       | Correction fields, request and decision status                            | Access, correction and deletion workflow                       | Request payloads and emergency-access reasons are AES-GCM encrypted using a key derived from `DATA_ENCRYPTION_KEY` (or the report key in development).                        |
| Operational messages   | Notification text, simulated SMS/WhatsApp templates                       | Reminders and workflow notifications                           | In-app notifications; SMS and WhatsApp are simulations only, with configurable cleanup.                                                                                       |

## Purposes, minimisation, and consent

- Use only synthetic patient information in this repository and its demo environment.
- Collect only fields needed for registration, care coordination, and the specified simulation workflows. Aadhaar is not required.
- Examination, imaging, teleconsultation, and data-processing consent are recorded separately with a language and text version. Grants and withdrawals are separate immutable events.
- Imaging and teleconsultation operations are blocked without current consent. Withdrawing imaging consent also prevents access to stored images; a signed link is not a substitute for current consent.
- Break-glass access is limited to clinical staff, one patient, read-only case/media views, and 30 minutes. It requires a reason, generates a high-severity audit entry, and notifies platform administrators and assigned doctors.
- District reporting returns aggregates only and suppresses small cells. Bulk identifiable audit exports are capped at 50 rows.

## Retention and deletion

Retention periods are adjustable by a super administrator through `/api/v1/admin/retention-policy`.

| Data type                       |                                       Default period | Enforcement                                                                                                                              |
| ------------------------------- | ---------------------------------------------------: | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication sessions         | 90 days maximum after session creation/expiry policy | Expired sessions are removed by MongoDB TTL; revoked/expired sessions are not usable.                                                    |
| In-app notifications            |                                             365 days | Daily sweep removes older notifications.                                                                                                 |
| Simulated SMS/WhatsApp messages |                                             365 days | Daily sweep removes older simulation records.                                                                                            |
| Clinical records                |                                             10 years | Daily sweep flags records for administrator/legal-hold review; it does not automatically destroy clinical evidence.                      |
| Audit evidence                  |                                     10 years minimum | Append-only evidence is retained; the sweep reports records beyond this configured minimum for governance review and does not delete it. |

Patients can request correction or deletion from the consent and privacy centre. A super administrator must approve or reject each request and provide a reason. Approved correction requests are applied and audited. Approved deletion requests anonymise core identity fields, deactivate the patient's account, revoke sessions, and remove locally encrypted images and uploaded reports. Required audit evidence, consent events, and signed clinical records may remain under a reviewed retention or legal-hold basis.

**Implementation limitation:** patient identity and clinical fields in MongoDB remain application-readable plaintext in this simulation. The encryption helper protects privacy-request payloads and break-glass reasons, while uploaded files are encrypted. This is not sufficient field-level encryption for real patient data. Before real-data use, deploy MongoDB client-side field-level encryption or an equivalent KMS-backed design, migrate existing fields, test every query and export path, and remove development key fallbacks.

## Roles and access

| Role             | Permitted scope                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| patient          | Own profile, own appointments/reports, own consent and privacy requests, own access history.                                        |
| health_worker    | Assigned patient registration and screening workflows in hospital scope.                                                            |
| doctor           | Assigned cases, clinical reviews and consultations in hospital scope; explicit emergency break-glass is time-limited and read-only. |
| navigator        | Assigned navigation tasks and workflow milestones; no unrestricted patient queue.                                                   |
| hospital_admin   | Operational administration for the authenticated hospital; no patient clinical details in statistics.                               |
| district_officer | Suppressed district aggregates only; no patient identifiers or patient-name endpoint access.                                        |
| super_admin      | Platform governance and audit functions. Clinical access is not implicit; emergency use must be break-glass and audited.            |

Route authorization is server-side. Denied 403/404 requests by authenticated users are recorded. Anomaly monitoring alerts platform administrators after a user opens at least 50 patient records in five minutes.

## Safeguards and open operational requirements

- Production API traffic must use HTTPS. HSTS is enabled; TLS must terminate at the API or a trusted loopback reverse proxy.
- Validation uses strict schemas and Mongo operator sanitisation. Image content is signature-checked; media is served without a download action and with a viewer watermark in the UI.
- Logs exclude request bodies, redact authorization/cookie headers, and record safe error metadata without stack traces or patient names.
- Configure unique, KMS-managed encryption keys in production. The development fallback between data and report keys is for simulation only.
- Local encrypted files and Mongo volumes are not a production backup or storage architecture.
- Review providers, residency, access, key rotation, deletion, breach response, and retention before enabling any external service.
