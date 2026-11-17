# Phase 13 handover

## Release status

**Status: not production-ready; simulation only.** Local tests and builds are recorded in [the test report](./test-report.md). No cloud deployment, production certificate, managed database, managed encrypted object store, production backup schedule, or live-jury Playwright run was available or performed. Do not enter real patient information.

## Documentation map

- [Architecture and local run instructions](../README.md)
- [Database schema and data dictionary](./data-model.md)
- [OpenAPI route subset](./openapi.yaml) — explicitly incomplete; inspect the Express routes for the full API.
- [Installation and deployment constraints](./installation-deployment.md)
- [AI image service provenance and limitations](./ai-provenance.md)
- [Privacy-by-design and role scopes](../PRIVACY-BY-DESIGN.md)
- [Backup and recovery runbook](../BACKUP-AND-RECOVERY.md)
- [Synthetic evaluator accounts and demo walkthrough](./evaluator-demo.md)
- [Third-party code, asset, and AI disclosure](./third-party-disclosures.md)
- [Clinical-pilot roadmap](./roadmap-to-clinical-pilot.md)
- [Five-minute video script](./five-minute-demo-script.md)
- [Test and security check results](./test-report.md)

The admin permission catalogue is maintained in `server/src/config/adminPermissions.js` and exposed to authorized super administrators through `/api/v1/admin/permissions`. The privacy document describes the broader role scopes. Do not copy a manually maintained matrix into this handover and treat it as executable authorization.

## Deployment decision

Local Docker Compose is a development/demo topology, not a production deployment. Cloud provider, subscription/account, region, DNS, production identity, secrets manager, database, object storage, and approval to deploy have not been supplied. Production deployment is therefore **not performed**. See the deployment guide for blocking prerequisites.

## Readiness checklist

| Area | Status | Evidence / remaining work |
|---|---|---|
| Simulation banner and synthetic seed/reset | Implemented; reset command exists | Verify demo mode and seed locally; never use real data |
| Backend and AI image tests | Passed in this environment | See test report; backend has one skipped test |
| Frontend tests | Existing tests passed; Phase 13 component tests added | Re-run results recorded in the test report |
| Lint | Passed | Backend and client |
| Production client build | Passed with a large-chunk warning | Production-serving Docker image still missing |
| Prettier CI check | Passes | Previously failing source files were formatted; hashed generated service-worker artifacts are excluded |
| Dependency audit | Partial | Python and backend results clean after Python updates; client has unresolved low/moderate advisories |
| Playwright live-jury scenarios | Not run | No Playwright harness or configured live stack |
| Lighthouse / throttled mobile | Not run | No measured report |
| OpenAPI | Partial | Selected routes described; complete route/schema coverage is still required |
| Cloud deployment / CI deploy | Not done | No provider details, credentials, or deployment pipeline |
| Evaluator login credentials | Not ready | Synthetic role identities are seeded, but no demo passwords are provisioned |
| Production storage / encryption / backups | Not ready | Current implementation and limitations are documented; managed services and verification are absent |
