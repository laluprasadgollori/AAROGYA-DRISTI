# Installation and deployment guide

## Local simulation

Prerequisites: Docker Desktop with Compose, Node.js 20 or later, and Python 3.12 or later for the separate AI service tests.

From the project directory:

```powershell
Copy-Item .env.example .env
docker compose up --build
```

Open the client at `http://localhost:5173` and the API health endpoint at `http://localhost:4000/api/v1/health`. The Compose file starts MongoDB, the Express API, the illustrative FastAPI image service, and the Vite development server. To stop, run `docker compose down`. Do not add `-v` unless you intend to delete local demo data.

To run checks without Compose:

```powershell
Set-Location server
npm ci
npm test
npm run lint

Set-Location ..\client
npm ci
npm test
npm run lint
npm run build

Set-Location ..
python -m pip install -r ai-image-service\requirements.txt
python -m pytest ai-image-service\tests
```

Seed synthetic fixtures with `npm run seed` from `server`; reset/reseed synthetic records with `npm run seed:reset`. The reset preserves append-only audit evidence. Seeded account identities have no evaluator password; create credentials through a separately approved account-provisioning process. Do not add a shared default password to source control.

## Environment and secret handling

`.env.example` contains local simulation values and placeholders. It is not a production configuration. The API validates required environment variables at startup. Production secrets must be injected through a managed secret store, not copied into an image, compose file, repository, CI log, or browser-visible variable. Rotate all development JWT, MFA, report, and deduplication keys before any environment outside a disposable local demo.

Variables and integrations include MongoDB URI; access/refresh JWT secrets; client origin; report and data-encryption keys; local report storage; optional AI provider credentials and URL; maps; Daily video; SMTP; and browser-visible maps/avatar URLs. Any `VITE_*` value is public to browser users and must never contain a secret.

## Production blockers

The existing Compose stack and Dockerfiles are not a production package:

- The client image runs the Vite development server instead of serving a production build from a hardened static web server.
- The database is a local Mongo container; no Atlas or managed database has been provisioned.
- Report/image storage is not integrated with a managed encrypted object-storage provider. The health endpoint currently reports optional storage configuration, not a verified live storage check.
- TLS termination, a public domain and valid certificate, WAF/ingress, production secrets manager, production CORS origin, and network policies are not configured.
- The app does not configure a CI deployment job. The current GitHub Actions workflow runs checks only.
- Backup and restore instructions are documented, but no production scheduler, remote backup target, or verified restore exercise exists.
- The application has not had the independent security, clinical governance, privacy, and operational review required before real-patient use.

No cloud resources were created. To proceed, the deployment owner must select a provider and region, supply an authorized subscription/account and DNS domain, provision database/object-storage/key-management services, approve the change, and provide the deployment target. Never paste secrets into chat or commit them; use the provider's secret manager and authenticated deployment workflow.

## CI/CD and monitoring status

`.github/workflows/ci.yml` runs backend/client lint and tests, formatting checks, a client build, and the AI image-service tests plus Python dependency audit on pushes and pull requests. It does not publish images, deploy on merge, run Lighthouse/Playwright, or upload a formal SBOM. The API exposes `/api/v1/health`; logs are structured and sensitive request fields are redacted. Uptime/error monitoring and production alert destinations are not configured.

Before production, add protected-environment approvals, reproducible image builds, image and dependency scanning, artifact signing, staging smoke tests, deployment rollback, uptime/error monitoring, and a verified recovery objective.
