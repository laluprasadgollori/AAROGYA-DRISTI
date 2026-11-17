# Database model and data dictionary

All records use Mongoose timestamps (`createdAt`, `updatedAt`). Every record created by the demo seeder is marked `isSynthetic: true`; reset deletes only synthetic seed records. Identifiers below are MongoDB references unless noted otherwise.

## Entity relationships

```mermaid
erDiagram
  USER ||--o| DOCTOR_PROFILE : has
  HOSPITAL ||--o{ DOCTOR_PROFILE : hosts
  USER ||--o{ PATIENT : creates
  USER o|--o| PATIENT : links
  PATIENT ||--o{ CONSENT : grants
  USER ||--o{ CONSENT : records
  PATIENT ||--o{ CARE_ASSIGNMENT : receives
  USER ||--o{ CARE_ASSIGNMENT : assigned
  PATIENT ||--o{ APPOINTMENT : books
  USER ||--o{ APPOINTMENT : attends
  HOSPITAL ||--o{ APPOINTMENT : hosts
  HOSPITAL ||--o{ SLOT_TEMPLATE : defines
  USER o|--o{ SLOT_TEMPLATE : schedules
  HOSPITAL ||--o{ SLOT_BLOCK : blocks
  USER o|--o{ SLOT_BLOCK : unavailable
  USER ||--o{ SLOT_BLOCK : creates
  PATIENT ||--o{ REPORT : owns
  USER ||--o{ REPORT : uploads
  PATIENT ||--o{ SCREENING : screened
  USER ||--o{ SCREENING : conducts
  SCREENING ||--o{ MEDIA_ASSET : includes
  PATIENT ||--o{ MEDIA_ASSET : belongs
  SCREENING ||--o{ AI_OUTPUT : receives
  MEDIA_ASSET ||--o{ AI_OUTPUT : analyzed
  SCREENING ||--o{ CLINICAL_REVIEW : reviewed
  AI_OUTPUT o|--o{ CLINICAL_REVIEW : informs
  USER ||--o{ CLINICAL_REVIEW : signs
  PATIENT ||--o{ REFERRAL : referred
  HOSPITAL o|--o{ REFERRAL : destination
  PATIENT ||--o{ INVESTIGATION : investigated
  REFERRAL o|--o{ INVESTIGATION : leads_to
  PATIENT ||--o{ CONSULTATION : consults
  USER ||--o{ CONSULTATION : clinician
  PATIENT ||--o{ AI_CHAT_SESSION : chats
  CONSENT ||--o{ AI_CHAT_SESSION : authorizes
  PATIENT ||--o{ MEDICINE_REMINDER : receives
  PATIENT ||--o{ REMINDER_LOG : records
  MEDICINE_REMINDER ||--o{ REMINDER_LOG : tracks
  USER o|--o{ HEALTH_CONTENT : authors
  USER ||--o{ LEARNING_PROGRESS : learns
  HEALTH_CONTENT ||--o{ LEARNING_PROGRESS : tracks
  PATIENT ||--o{ NAVIGATION_TASK : needs
  USER ||--o{ NAVIGATION_TASK : assigned
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ AUTH_SESSION : signs_in
  USER o|--o{ AUDIT_LOG : performs
  USER ||--o{ SYNC_OPERATION : submits
```

`Counter` is an internal sequence collection for collision-safe patient codes.

## Data dictionary

| Model              | Purpose and key fields                                                                                                                                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `User`             | Identity and role (`patient`, `health_worker`, `doctor`, `navigator`, `hospital_admin`, `district_officer`, `super_admin`); doctors require `doctorType` (`medical_officer` or `specialist`). Email is unique; password hashes are excluded from normal reads. |
| `Patient`          | Generated unique `patientCode` (`AD-YYYY-NNNNNN`), name, `dob` or age, sex, phone, village/habitation/gramPanchayat/mandal/PHC, optional `aadhaarLast4`, duplicate hash, exposure history, symptom history. Full Aadhaar is not accepted.                      |
| `Consent`          | Patient, consent type, status, collection method, grant/revocation time, and recording user.                                                                                                                                                                   |
| `CareAssignment`   | Patient, assigned user, assigning user, status and assignment/completion times. Active patient-assignee pairs are unique.                                                                                                                                      |
| `Hospital`         | Unique facility code, name/type, phone, address including optional PIN code, opening hours, departments, verification state, and optional GeoJSON point. Location search excludes unverified and synthetic records.                                            |
| `DoctorProfile`    | Unique doctor user, doctor type, qualification, registration number, hospital, specialties and supported languages.                                                                                                                                            |
| `SlotTemplate`     | Hospital/optional doctor, department, weekly weekdays/time range, slot length, and active state for recurring availability. Capacity is fixed at one to preserve the unique active doctor/time booking invariant.                                              |
| `SlotBlock`        | Hospital/optional doctor date-time block, reason, and creating administrator for leave or holidays.                                                                                                                                                            |
| `Appointment`      | Patient, doctor, facility, department, time range, type, status and creator; desk status includes attended/missed with a recorded missed reason. Each active doctor/time slot has one booking.                                                                 |
| `AiConfiguration`  | Platform AI provider/model, enabled languages, avatar flag, emergency number, feature flags, and versioned safety/disclaimer text history.                                                                                                                     |
| `Screening`        | Patient, screening type, screening health worker, status, screening/follow-up times and notes.                                                                                                                                                                 |
| `MediaAsset`       | Patient/screening, uploader, private object key, media type/size/hash, and required capture-consent reference.                                                                                                                                                 |
| `AiOutput`         | Screening/patient/media references, model name/version, `notForClinicalUse: true`, advisory state, optional explicitly localised overlay, generation time. Append-only.                                                                                        |
| `ClinicalReview`   | Screening/patient, version and superseded review, `agree`/`disagree`/`defer`, signed conclusion, signing doctor and timestamp. Append-only; a service creates the next version.                                                                                |
| `Referral`         | Patient, source screening, referring user, destination, reason, urgency, status and appointment link.                                                                                                                                                          |
| `Investigation`    | Patient, screening/referral, investigation type and state, classification and classification source/user. `pathology_confirmed` is only accepted with a pathology source; AI outputs have no classification field.                                             |
| `Consultation`     | Patient, doctor, appointment/facility, mode, times, status, clinician notes and follow-up.                                                                                                                                                                     |
| `AiChatSession`    | Patient/user, required consent, session status and role-tagged messages. Assistant messages must be marked AI and advisory-only.                                                                                                                               |
| `MedicineReminder` | Patient, creator, medicine label/instructions, schedule/timezone, start/end and active state.                                                                                                                                                                  |
| `ReminderLog`      | Patient-owned reminder reference, scheduled time, and patient-recorded taken/skipped status.                                                                                                                                                                   |
| `Report`           | Patient-owned PDF/JPG/PNG metadata, SHA-256 integrity value, and encrypted storage key; encrypted at rest using AES-256-GCM.                                                                                                                                   |
| `Prescription`     | Patient, prescribing clinician, issue time, recorded medicine instructions, and notes; clinician creation requires active patient-approved prescription access.                                                                                                |
| `HealthContent`    | Unique slug/language, title/body, category, optional department, video URL, bilingual caption tracks, author and publication state/time.                                                                                                                       |
| `LearningProgress` | Unique user/content pair, percentage and start/completion times.                                                                                                                                                                                               |
| `NavigationTask`   | Patient, assigned navigator, creator, task type/status, due/completion times and notes.                                                                                                                                                                        |
| `Notification`     | Recipient, category, localized title/body, read time and optional expiry.                                                                                                                                                                                      |
| `AuthSession`      | User, hashed refresh token, creation/last-activity/expiry times, revocation status, IP address and user-agent. Refresh hashes are excluded from normal reads; sessions are rotated on refresh.                                                                 |
| `AuditLog`         | Actor/role, login/read/create/update/export action, resource identity, event time, request ID and source IP/user-agent. Update/delete operations are blocked.                                                                                                  |
| `SyncOperation`    | Unique client-generated `clientOpId`, actor, operation/entity, payload hash and processing state for offline idempotency. Raw payloads are not stored.                                                                                                         |

### Sensitive-field and invariant notes

- Patient search has a text index; a database index cannot enforce authorization. Search endpoints must be restricted to approved server-side roles and audited before they are added.
- `duplicateDetectionHash` is a keyed HMAC-SHA-256 of normalized name, DOB (or age when DOB is unavailable), village and phone. Keep `PATIENT_DEDUPE_SECRET` separate from JWT keys and plan a re-hash when rotating it. It is not a replacement for authorization or encryption.
- `AiOutput` and `AuditLog` reject document saves after creation and standard update/delete query methods. Audit access logging and authorization middleware still need to be wired into future clinical routes.
- Clinical review version uniqueness is scoped to a screening. Concurrent version conflicts return a retryable conflict from the append service; callers should reload before retrying.
- The reset job clears only synthetic records in the four collections written by the seed job (`User`, `Hospital`, `DoctorProfile`, `Patient`). It leaves all non-synthetic data and append-only audit history untouched.
