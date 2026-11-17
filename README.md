# Aarogya Drishti

An AI-powered healthcare and virtual doctor platform simulation. Authentication, role-based access, patient profile and timeline, hospital discovery, appointment requests, encrypted report uploads, patient-entered reminders, education progress, care navigation, aggregate district reporting, real-time in-app notifications, and an offline emergency screen are implemented. It is not a clinical system.

> **SIMULATION - NOT FOR CLINICAL USE**

## Architecture

```mermaid
flowchart LR
  Browser[React + Vite client]
  API[Express API /api/v1]
  Mongo[(MongoDB)]
  ImageAI[Illustrative FastAPI image service]
  Storage[Optional object storage]
  AI[Optional AI provider]
  Maps[Optional maps provider]
  Mail[Optional SMTP]

  Browser -->|Vite proxy /api/v1| API
  Browser <-->|Socket.IO notifications| API
  API --> Mongo
  API -. optional advisory .-> ImageAI
  API -. configured in a later phase .-> Storage
  API -. configured in a later phase .-> AI
  API -. configured in a later phase .-> Maps
  API -->|reset email when configured| Mail
```

### Project layout

- `client/` — React, Vite, Tailwind CSS, React Router, and English/Telugu i18n.
- `server/` — Express ES modules, validated environment configuration, Mongoose models, versioned routes, authentication/RBAC, patient APIs, synthetic seed/reset jobs, and tests.
- `ai-image-service/` — isolated FastAPI `ModelProvider` placeholder for the oral-screening pathway; it does not inspect pixels and is not a validated diagnostic model.
- `docker-compose.yml` — local MongoDB, API, and client services.
- `docs/data-model.md` — entity relationship diagram and database data dictionary.

## Run with Docker Compose

Requirements: Docker Desktop with Compose, and Node.js 20+ only if running tests or lint locally.

From this directory:

```powershell
Copy-Item .env.example .env
docker compose up --build
```

Open [http://localhost:5173](http://localhost:5173). The API health check is at [http://localhost:4000/api/v1/health](http://localhost:4000/api/v1/health). Stop the services with `docker compose down`; add `-v` only if you intend to delete the local MongoDB data volume.

The `.env` values are simulation-only development values. Replace the JWT, MFA-encryption, report-encryption, and patient-deduplication secrets and configure production secrets through a secret manager before deploying. Encryption keys require 64 hexadecimal characters. Configure SMTP to enable password-reset email delivery; until then the endpoint returns the same privacy-preserving response but logs that delivery is not configured. Configure `MAPS_KEY` only in the server environment for Google Places API (New), restrict it to Places API, and never expose it to the browser. `VITE_MAPS_KEY` is a browser-visible Google Maps JavaScript API key; restrict it to the deployed site referrers and Maps JavaScript API. If either key is missing, manual search and verified hospital directory records remain available. Location searches return only Google Places data or verified, non-synthetic hospital records; appointment availability is not inferred. AI explanation and live AI Doctor chat remain unavailable unless `AI_API_KEY` and `AI_API_URL` are configured. The explanation request sends only terms explicitly entered by the patient, never the report file or patient identity.

## Authentication and access control

- Patient registration and sign-in: `POST /api/v1/auth/register` and `POST /api/v1/auth/login`.
- Patient registration collects demographic and contact details, assigns an immutable `AD-YYYY-NNNNNN` Patient ID, and stores allergy and medical-history text encrypted at rest. Profile reads and updates are available at `GET/PUT /api/v1/patients/profile` (also `GET/PATCH /api/v1/patients/me`).
- Registration QR codes are generated with `POST /api/v1/qr/generate` using `{ "purpose": "registration" }`; the opaque random token expires after 20 minutes and is single-use. Validate with `GET /api/v1/qr/validate/:token`, then register with `POST /api/v1/qr/register`. No patient details are encoded in the QR.
- A patient can create a private portal QR with authenticated `POST /api/v1/qr/generate` using `{ "purpose": "patient_portal" }`. It opens sign-in only; `POST /api/v1/qr/lookup` requires the matching patient account and returns only that patient's Patient ID. Portal QR tokens expire after 30 days and are revoked when refreshed.
- Mobile OTP verification is not configured in this simulation. Do not treat a phone number as verified. Aadhaar lookup or verification is not implemented.
- Session lifecycle: `POST /api/v1/auth/refresh` and `POST /api/v1/auth/logout`; refresh credentials are rotated, stored only as a hash, and sent to the browser in a secure, HttpOnly cookie.
- Password recovery: `POST /api/v1/auth/forgot-password` and `POST /api/v1/auth/reset-password`. Reset links require SMTP configuration, are single-use, and are delivered bilingually in English and Telugu.
- Staff accounts: `POST /api/v1/admin/users`, restricted to super admins and hospital administrators; hospital administrators can create only hospital-scoped roles within their own hospital. Staff receive a temporary password and must change it at first sign-in.
- Account and session management: `GET/PATCH /api/v1/users/me`, `POST /api/v1/users/me/change-password`, `GET /api/v1/users/me/sessions`, and `DELETE /api/v1/users/me/sessions/:id`.
- Doctors, hospital administrators, and super admins must enroll in MFA using `/api/v1/auth/mfa/setup` and verify using `/api/v1/auth/mfa/verify`.

The client has bilingual English/Telugu login, patient registration, recovery, MFA, profile and session pages, and role-specific workspaces. Server middleware is authoritative; frontend route guards are for navigation and UX only.

For a local-only UI demo, set `DEMO_ACCOUNTS_ENABLED=true` in the server's development environment and run `npm run seed:demo` from `server/`. The flag is rejected outside `NODE_ENV=development`; it defaults to false. The portal page fetches demo credentials from a no-store, development-gated API endpoint rather than bundling passwords in the client. Never enable this setting in a deployed environment.

## Interface and navigation (Phase 12)

The client uses a responsive healthcare theme (`#0B7A75`, `#16B8A6`, `#F4FAFA`, `#102A2A`, and `#F4B942`) with light/dark modes, reduced-motion support, and a collapsible mobile workspace menu. Only explicitly marked demo sessions receive sample dashboard previews; regular patient and doctor dashboards continue to use live API data, and hospital and super administrators open their database-backed consoles.

To scan a generated QR from a phone during local testing, use a frontend URL reachable from that phone (for example, the development machine's LAN address) for `CLIENT_URL`, allow the frontend and API ports through the local firewall, and start Vite with its configured host binding. A `localhost` QR URL resolves to the phone itself, so it will not work from a separate device. Physical-device testing must still be completed on the target phone and network.

## Patient simulation features

- Patient-only endpoints provide `/patients/dashboard`, `/patients/profile`, `/medical-records`, `/prescriptions`, `/notifications`, `/departments`, `/education/videos`, and `/education/progress`, alongside the read-only timeline, authenticated facility discovery, appointment booking/cancel/reschedule, reports, reminders/history, and department-filtered education. Medical records support `GET/POST /api/medical-records`; patient records and prescriptions are resolved from the authenticated user, never from a browser-supplied patient ID. Patients read `GET /api/prescriptions`; doctors create `POST /api/prescriptions` only after an active assignment and explicit patient approval for the `prescriptions` access scope. Notifications support `GET /api/notifications` and `PATCH /api/notifications/:id/read`. Education supports department/language-filtered videos, `GET/POST /api/education/progress`, and `GET /api/departments`. Published education may include department tags and English/Telugu caption tracks.
- Profile photos are limited to JPEG/PNG files up to 5 MB, encrypted in the local report-storage adapter, and served inline through an audited, owner-bound URL that expires after five minutes. Production use requires an encrypted managed object-storage adapter and key management review.
- Appointment slots use active hospital/doctor templates and blocks in Asia/Kolkata; a doctor with no configured templates gets a simulation default of 30 minutes from 9:00 AM to 5:00 PM. Docker Compose and CI run MongoDB as a replica set so booking and rescheduling can use transactions. Configure equivalent replica-set topology locally before testing booking.
- Report files are size/type/signature checked and encrypted using AES-256-GCM in the local `report-data` Docker volume. Download URLs expire after five minutes and are audited. This local file adapter is for simulation only; production requires managed encrypted storage, key rotation, backups, retention controls, and a reviewed access model.
- Reminder schedules are user-entered and cached in IndexedDB. Browser notifications can fire only while the reminder screen is open and notification permission has been granted; this is not a background notification service and never recommends medicines or doses. Reminder notification text does not include the medicine name.
- The emergency screen prioritizes India's 112 number and is part of the cached app shell for offline access after the app has loaded once. Hospital listings remain available as a list when the map cannot load. Offline directions, clinical care, and emergency dispatch are not provided by this application.
- Report explanations are disabled by default. When configured, only user-selected terms are sent to the configured AI endpoint, and every response states that it is informational and not a diagnosis.

## Doctor dashboard and patient access approval (Phase 6)

The doctor workspace presents the doctor's professional profile, availability, assigned-patient overview, appointment counts, consultation and prescription counts, and notifications. Its dashboard and assigned-patient APIs are `GET /api/v1/doctors/dashboard` and `GET /api/v1/doctors/patients`. Assigned-patient discovery returns only minimal identity details; clinical queue, screening, case timeline, diagnostic, and consultation information is withheld until the patient approves the matching access scope.

Doctors request patient-specific access with `POST /api/v1/consents/request`, including the requested scope and purpose. Patients review the doctor's name, hospital, purpose, and timestamps in the consent centre and can allow, reject, or revoke access using `GET /api/v1/consents/patient`, `PATCH /api/v1/consents/:id/approve`, `PATCH /api/v1/consents/:id/reject`, and `PATCH /api/v1/consents/:id/revoke`. Requests and decisions are append-only and audited. Backend handlers enforce assignment, hospital, and approved scope on every protected record read; the client does not grant access.

## Care assignment administration

Super admins and hospital admins can manage care teams from the role-specific **Care management** page. Super admins first select a hospital and link synthetic patient records to it; patient records cannot be moved or unlinked while active assignments exist. Hospital admins are restricted to their own hospital and can assign only its active doctors and health workers. The server verifies that the patient and staff member both belong to the selected hospital, while cancellations preserve assignment history.

The management API is under `/api/v1/admin`: `GET /care-management`, `PATCH /patients/:id/hospital` (super admin only), `POST /care-assignments`, and `PATCH /care-assignments/:id/cancel`. Access is enforced server-side, and patient/staff relationship checks also require matching hospital links before clinical records can be opened. Management reads, patient links, and assignment changes are audit-logged. Legacy patient records remain unlinked until a super admin associates them with a hospital. Care-management changes use MongoDB transactions, so use a replica-set deployment (as configured in Docker Compose and CI); older assignments whose staff no longer belongs to the patient's hospital are shown without staff identity so an authorized hospital administrator can review and cancel them. Super admins also get a separate queue for active assignments on unlinked patients; staff identifiers are omitted from this queue.

## Super-admin and hospital-admin dashboards (Phases 7-8)

The separate admin workspaces use database-backed dashboard and reporting endpoints: `GET /api/v1/admin/dashboard`, `/statistics`, and `/reports`. Super admins can manage hospitals and review platform-wide directories; hospital administrators are scoped server-side to their assigned hospital for doctor, patient, appointment, profile, and report access. Admin patient directories expose minimal demographics only, not medical records. Clinical data remains protected by the patient-consent checks described above. Hospital mutations include `POST /api/v1/admin/hospitals`, `PUT` and `DELETE` `/api/v1/admin/hospitals/:id` (DELETE deactivates rather than removing history), and `PATCH /api/v1/admin/hospitals/:id/verification`. Doctor and appointment directories are available at `/api/v1/admin/doctors` and `/api/v1/admin/appointments`; user status changes use `PATCH /api/v1/admin/users/:id/status`. Dashboard modules include hospital, doctor, patient, department, appointment, QR, video, reporting, audit, AI configuration, and settings views. Hospital profile management supports contact information, facilities, location, and departments.

Phase 8 also exposes hospital, doctor, and appointment APIs at `/api`: hospitals use `POST/GET /hospitals`, `GET/PUT /hospitals/:id`, and `PATCH /hospitals/:id/verification`; doctors use `POST/GET /doctors`, `GET/PUT /doctors/:id`, and `PATCH /doctors/:id/verification`. Hospital creation and verification are super-admin-only; hospital administrators can edit only their own active hospital and manage its doctors. Appointment booking history is available through `GET /appointments`, and patients can book with `POST /appointments`, find schedule-aware slots with `GET /appointments/available-slots`, cancel or reschedule with `POST /appointments/:id/cancel` and `/reschedule`, and request allowed status changes with `PATCH /appointments/:id/status`. Slot checks reject intersecting time intervals; booking and rescheduling serialize on a doctor/local-date lock inside a MongoDB transaction, in addition to the unique active start-time index, so concurrent overlapping requests cannot both commit.

## Google Maps and nearby hospitals (Phase 10)

Patient location endpoints are available at `/api/locations` and `/api/v1/locations`: `GET /nearby-hospitals` accepts latitude, longitude, radius, and optional type/department filters; `GET /search` accepts a village, city, or PIN-code query; `GET /hospital/:id` returns a verified directory or Google Place detail; and `GET /directions` returns a safe Google Maps directions URL for a selected hospital. All endpoints require patient authentication and are rate-limited. Browser location is requested only after the patient selects **Use my location**. If permission is denied, manual text search remains available.

When configured, the server uses Google Places API (New) for nearby/text searches and place details. Google results contain only fields returned by Google; Google Places does not provide authoritative hospital departments or appointment availability. Type/department filters therefore use only verified, non-synthetic hospital directory records. Without server Places credentials, searches use those same verified records, including their recorded PIN codes and coordinates. Distances are approximate straight-line distances, not travel times. The client map uses `VITE_MAPS_KEY`; this browser key is visible by design and must be restricted to the deployed site referrers and Maps JavaScript API. Keep `MAPS_KEY` on the server only, restrict it to Places API (New) and stable server egress IPs where possible. No keys are returned by the API.

## AI Health Assistant (Phases 5 and 9)

The patient AI conversation is consent-gated and advisory-only. Its session routes remain under `/api/v1/ai`: `POST /sessions` starts a session, `POST /sessions/:id/message` sends a message, `POST /sessions/:id/end` closes it, and `GET /sessions/:id/summary` or `/summary.pdf` retrieves the informational summary. `GET /languages` returns configured conversation languages. A patient can attach a closed summary to an upcoming appointment; the assigned doctor can read it through `/doctor/appointments/:appointmentId/summary`. Super-admin AI settings are available at `/api/v1/admin/ai-settings`.

The patient-facing AI Doctor APIs are available at `/api/ai-doctor` and `/api/v1/ai-doctor`. `GET /status` reports service availability without exposing secrets. `POST /chat` accepts `{ "sessionId": "...", "message": "..." }`. `POST /voice` accepts raw `audio/webm`, `audio/ogg`, or `audio/mp4` with `sessionId` as a query parameter and returns the transcript and reply. `POST /speech-to-text` uses the same audio format and query parameter; `POST /text-to-speech` accepts `{ "sessionId": "...", "text": "..." }`. `GET /history` lists consented sessions and `GET /history/:id` reads a patient's own transcript. `POST /summary` accepts `{ "sessionId": "..." }`; `POST /feedback` accepts a session ID and helpful/not-helpful rating.

The server checks emergency red flags before calling a model and responds with India's 112 emergency number first. Requests for medication recommendations and identity questions receive fixed safe responses. Generated replies are post-filtered before being persisted or sent to the browser. The AI never confirms or rules out cancer or any other disease, stages cancer, prescribes, or replaces a clinician. It asks relevant follow-up questions, gives general precautions, and can recommend a department as a care-navigation suggestion only. Only a clinician's separate signed review can be a clinical conclusion.

The server checks emergency red flags before calling a model and responds with India's 112 emergency number first. Requests for medication recommendations and identity questions receive fixed safe responses. Generated replies are post-filtered before being persisted or sent to the browser. The AI never confirms or rules out cancer or any other disease, stages cancer, prescribes, or replaces a clinician. Only a clinician's separate signed review can be a clinical conclusion.

Conversation consent is recorded before a session starts. Text is stored as source-tagged `online_ai` messages and can be reviewed in consultation history. Camera permission is requested only after the user checks the media-consent dialog; the camera provides a local preview only and is not uploaded or recorded. Microphone permission is likewise explicit. Browser speech recognition and synthesis are preferred where supported; optional cloud STT/TTS receives temporary audio or generated assistant text only when configured. Patients can find hospitals by department and location, then continue through the existing real appointment-booking flow. Missing cloud credentials are reported explicitly; online AI chat never substitutes a canned response for the configured model. Clinical access and summary exports are audit-logged.

AI configuration:

- `AI_API_KEY`, `AI_API_URL`, and `AI_MODEL` configure an OpenAI-compatible chat-completions endpoint. Provider secrets are environment-only and are not editable in the admin UI.
- `AI_PROVIDER=disabled` disables model-backed conversations. Optional `AI_STT_URL` accepts multipart form fields `file`, `model`, and `language`, and must return JSON containing a non-empty `text`. Optional `AI_TTS_URL` accepts JSON fields `model`, `voice`, `input`, and `response_format`, and returns raw MP3 audio. Speech endpoints must use HTTPS except for localhost development.
- `VITE_AI_AVATAR_STREAM_URL` is an optional browser-visible HTTPS video URL. It is used only when the super-admin enables the avatar provider. Do not include credentials in its URL; use a public licensed or synthetic asset and configure any provider authorization outside the URL.
- English and Telugu are the supplied conversation languages and each has server-side safety responses. Add a language in `server/src/config/aiLanguages.js` with its emergency, refusal, identity, system-prompt, and safety-pattern entries before enabling it. Matching UI translations must also exist in both locale resources for the app's supported interface languages.

The local avatar is an original, gender-selectable Indian doctor illustration rendered by the application; it uses no real person's likeness and has no external image attribution. It supports blinking, expressions, listening/thinking/speaking states, and speech animation. It is not a photoreal pre-rendered video; an approved HTTPS provider video can be configured as described above. The PDF embeds Noto Serif Telugu from the `@fontsource/noto-serif-telugu` package, distributed under the SIL Open Font License 1.1.

SSE chunks are currently emitted after the complete model response has passed the safety filter, rather than forwarding unreviewed provider tokens. Provider interoperability, real streaming-avatar integration, and provider-backed speech are not end-to-end tested in this simulation.

## Offline PWA and sync (Phase 6)

The client uses Workbox through `vite-plugin-pwa`. Production builds include the app shell and static assets, with an install prompt and update notice. Hospital and doctor directory GETs and published education GETs use a seven-day stale-while-revalidate cache. Authentication, user-specific records, location searches, Google Places responses, reports, and other writes are not cached. Education videos are downloaded only after the user requests it; emergency guidance is part of the app shell after the first successful load. Clearing downloads preserves the app-shell precache and queued writes.

Private IndexedDB stores (timeline records, reminders, AI chat notes, and outbox payloads) are encrypted with AES-GCM using a key derived from a random, per-user session secret. The secret is kept in `sessionStorage` and removed when the signed-in user logs out or changes. This is at-rest protection, not an XSS defense; do not use real patient data. Guest registration details are encrypted before they enter the outbox. Offline registrations remain incomplete until the service receives and accepts them. Unsent writes are cleared at logout as part of the private-data wipe.

A minimal identity snapshot in the current browser session can restore role-based navigation when the API cannot be reached. It carries no access token: server authorization remains mandatory, and offline screens can only read the current user's encrypted local cache or queue supported writes.

`POST /api/v1/sync/batch` accepts up to 25 operations with UUID `clientOpId` values. It currently handles `patient_registration` (alone and before sign-in), `appointment_request`, `learning_progress`, `consultation_note`, and `screening_draft`. The server records operation IDs in `SyncOperation`, validates each operation and role, and returns per-operation results; repeated IDs with a different payload become conflicts. Appointment requests saved offline are pending requests, not confirmed bookings. Retry uses exponential backoff; the Offline Storage page exposes pending items, permanent failures, and conflict choices.

Offline reminders and reminder check-ins are device-only because no reminder sync operation exists yet. Browser notifications may be shown only while the reminder screen is open and permission has been granted. Account reminder edits require a connection. Local appointment and learning progress writes are queued and synced when the API health ping succeeds.

The AI assistant offers three visibly labeled sources: `online_ai` (cloud, connected only), `local_ai` (optional Transformers.js model), and `preloaded` (reviewed bilingual FAQ). A local model is never downloaded unless the user opts in; the browser checks WebGPU/WASM and available memory first. If unsupported or unavailable, reviewed FAQ responses remain available. Offline AI uses English/Telugu safety rules, prioritizes 112 for emergency phrases, refuses medicine recommendations and diagnosis, and is advisory only. Speech recognition falls back to text when an offline voice engine is unavailable. Offline summaries are local-only; PDF export and appointment attachment require connectivity.

For manual offline verification, run `npm run build` and `npm run preview` from `client/`, load the app once, then use Chrome DevTools → Application → Service Workers and Network → Offline. Verify that the shell/emergency page opens, patient-specific API requests do not return cached data, and an appointment request is labeled pending. Restore connectivity and confirm that queued operations appear in the Offline Storage sync status. Lighthouse 13 no longer includes its former PWA category, so use its performance/accessibility/best-practices audits alongside Chrome DevTools checks for manifest, service-worker control, precache, and offline behavior. Browser/device capability and real push notification behavior are not guaranteed by this simulation.

## Video consultations (Phase 7)

Video appointments use Daily's managed WebRTC service. Configure both `DAILY_API_KEY` and `DAILY_DOMAIN` in the root `.env` (for example, `https://your-subdomain.daily.co`); the API validates that the domain uses HTTPS and never sends the API key to the browser. Without both settings, video appointments remain unavailable and users are directed to contact the clinic or select in-person care.

Patients can request video mode for consultation or follow-up appointments. A doctor confirms the request from the doctor appointments page. Only the assigned patient and doctor can view or join the appointment; access tokens are issued only with explicit consent and during the 15-minute-before to 30-minute-after join window. The room is private, limited to two participants, and starts with audio/video off. Screen sharing and chat are disabled. The application does not enable recording, transcription, or persist audio/video; it stores only room metadata, consent/join/leave timestamps, and clinician notes. The call UI offers local device preview, camera/microphone controls, and an audio-only join option.

Live media is transmitted through Daily. Before using this with real people or clinical data, configure the Daily account and contract for applicable privacy, security, and healthcare obligations, verify recording/transcription are disabled at the account level, and assess provider metadata retention and regional routing. This repository remains a synthetic-data simulation and does not certify regulatory compliance. The application does not store or expose Daily API secrets in client code. See Daily's [room API](https://docs.daily.co/reference/rest-api/rooms/create-room), [meeting-token API](https://docs.daily.co/reference/rest-api/meeting-tokens/create-meeting-token), [Daily JS call object](https://docs.daily.co/reference/daily-js/factory-methods/create-call-object), and [content security policy guidance](https://docs.daily.co/docs/guides/privacy-and-security/content-security-policy).

To test the integration end to end, set the two Daily environment variables, start MongoDB and the API, create a video appointment, confirm it as the assigned doctor, then join from separate patient and doctor sessions within the join window. Verify consent gating, device denial/audio-only behavior, doctor-only appointment confirmation and visit ending, and that no recording/transcription is enabled in the configured provider account. Provider-backed calls require valid Daily credentials and are not validated by unit tests alone.

## Screening and clinician review (Phase 8)

Health workers can record an oral-cavity screening only for a patient with an active care assignment. The intake captures explicit screening consent, patient-reported exposure history, symptoms/findings, and optional notes. Completed screenings require a linked consent record. Doctors see only completed screenings for their own assigned patients and can sign a versioned clinical review; each revision is appended and preserves the earlier signed review. Review decisions remain separate from any AI output.

This simulation does not enable patient-image capture or AI image analysis. It never creates an AI result from a browser-submitted value; the review screen clearly labels the AI collection as advisory-only and shows no result when none is attached. Offline screening drafts remain drafts until a health worker records consent and completes the online workflow. Seed data creates synthetic active assignments for demo health-worker and doctor accounts. Care-assignment administration is not included in this phase and must be provided by a trusted administrative process before onboarding non-demo staff.

Routes: `GET /api/v1/screenings/assigned-patients`, `GET /api/v1/screenings`, and `POST /api/v1/screenings` for health-worker intake; `GET /api/v1/screenings/:id` for assigned care staff; and `POST /api/v1/screenings/:id/reviews` for an assigned doctor. Clinical reads and writes are audit-logged. To exercise the flow, run the synthetic seed script, sign in as the demo health worker to record consent and a screening, then sign in as the doctor assigned to that synthetic patient to append a review.

## Oral screening and diagnostics (Phase 9)

The health-worker registration, screening media, AI advisory, diagnostic orders, and assigned-case timeline are under `/api/v1/screening-patients`, `/api/v1/screenings`, and `/api/v1/diagnostics`. Registration records examination, imaging, teleconsultation, and data-processing consent separately. Data-processing consent is required to save; image capture and upload require current imaging consent. Aadhaar is not required and only its last four digits are accepted. Offline registrations are encrypted locally and sync one at a time; a possible server-side duplicate becomes a conflict for staff review instead of silently creating another record.

The `/api/v1/screenings/:id/media/:mediaId/assess` endpoint calls the optional `AI_IMAGE_SERVICE_URL`. The supplied FastAPI service is explicitly an illustrative placeholder: it never reads image pixels, always returns `insufficient_image`, is not trained or validated for cancer detection, and must not be used for clinical decisions. AI outputs are append-only and marked `notForClinicalUse`. Clinicians create/update diagnostic orders through `/api/v1/diagnostics`; investigation updates retain prior versions and are audited. Reports are encrypted with the existing local AES-GCM adapter; this is a simulation-only storage implementation, not managed production object storage. The UI presents local captured previews with viewer watermarking; it does not provide a download action.

`docker compose up --build` starts the API with the internal `ai-image-service` container. For a local Python test run from the project directory:

```powershell
python -m pip install -r ai-image-service\requirements.txt
python -m pytest ai-image-service\tests
```

## Navigation, notifications and district reporting (Phase 10)

Navigators use `/workspace/navigator/tasks` and `/api/v1/navigation/tasks` to claim and update follow-up work, log contact attempts, request transport support, and record treatment milestones. Referral creation, investigation orders, and missed appointments create corresponding navigation tasks; overdue tasks are escalated once to a district officer, or to a platform administrator when none is active. Specialist-assessment completion is stored separately from referral status.

The in-app notification centre uses authenticated Socket.IO delivery with a REST refresh fallback. Hospital appointment desk actions create in-app updates and stored SMS/WhatsApp simulations only; no external messages are sent. Reminder content is bilingual and contains no clinical details.

District officers and super admins can open `/workspace/district_officer/district` or `/workspace/super_admin/district`, and query `/api/v1/district/dashboard` or export `/api/v1/district/export.csv`. These endpoints return only grouped counts, suppress every location group under five cases, and audit dashboard reads and exports. The location data currently has no coordinates, so the dashboard shows an accessible aggregate hotspot table rather than drawing a geographic map; no locations are fabricated.

## Consent, privacy and security governance (Phase 11)

The patient consent centre supports separate examination, imaging, teleconsultation, and data-processing records, withdrawal history, and correction or erasure requests. The corresponding API is under `/api/v1/consents`, `/api/v1/access/break-glass`, and `/api/v1/privacy`; super-admin decisions and retention-policy controls are under `/api/v1/admin/privacy` and `/api/v1/admin/retention-policy`. Break-glass access is read-only, scoped to a patient, expires after 30 minutes, and creates a high-severity audit event. Audit records are append-only and exports are capped at 50 entries.

See [PRIVACY-BY-DESIGN.md](./PRIVACY-BY-DESIGN.md) for the data inventory, purposes, roles, retention, and safeguards, and [BACKUP-AND-RECOVERY.md](./BACKUP-AND-RECOVERY.md) for backup and restore guidance. These documents describe important limits: patient and clinical MongoDB fields are not yet field-level encrypted, backup scheduling and remote retention are not configured, and the local encrypted media adapter is not a production object-storage service. Do not use real patient information; real-world use requires appropriate health-authority authorization, clinical protocols, ethics review, and independent security/privacy review.

## Run locally without Docker

Start a MongoDB instance, then in separate terminals:

```powershell
Copy-Item server\.env.example server\.env
Set-Location server
npm ci
npm run dev
```

Set `MONGO_URI` in `server\.env` to your local MongoDB URI. MongoDB must be running for the authentication security tests. In another terminal:

```powershell
Set-Location client
npm ci
npm run dev
```

The Vite development server proxies `/api/v1` and `/socket.io` to `http://localhost:4000`. Override the proxy target with `API_PROXY_TARGET` if needed.

## Checks

Run from each project directory:

```powershell
npm run lint
npm test
npm run format:check
```

For the client, also run `npm run build`. The GitHub Actions workflow runs these checks on pushes and pull requests.

From `server/`, `npm run seed` inserts synthetic doctors, hospitals, patients, and active care assignments used by the screening workflow. With the development-only flag enabled, `npm run seed:demo` creates the three synthetic portal accounts. `npm run seed:reset` removes and recreates only synthetic records; it never deletes non-synthetic records or audit history.

## API health

`GET /api/v1/health` reports API, MongoDB, and optional-storage configuration status. It returns HTTP 503 when MongoDB is disconnected. Storage is reported as `not_configured` or `configured_unverified`; a provider health check is intentionally not claimed before storage integration exists.

## Phase 13 handover

The test results, local installation notes, deployment blockers, evaluator demo guidance, AI provenance, and remaining release gates are collected in [docs/phase13-handover.md](./docs/phase13-handover.md). The OpenAPI document is a selected route subset, not yet a complete API contract.

## Scope and safety

This remains a non-clinical simulation. Its optional seed data is synthetic. Do not enter real patient information or deploy it for clinical use. The local report-storage adapter, appointment slot defaults, maps, notification scheduling, and AI provider configuration are simulation-grade and require independent security, clinical, operational, and privacy review before any real-world use. AI output is advisory only and is never a diagnosis or clinical conclusion.
