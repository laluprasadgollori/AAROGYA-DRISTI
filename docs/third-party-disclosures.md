# Third-party code, assets, and AI disclosure

## Direct dependency license inventory

The following SPDX identifiers were read from the installed direct dependency package metadata for this handover. Exact versions are recorded in the npm lockfiles and Python requirements. This is not a transitive dependency inventory or a legal opinion.

| License | Direct packages |
|---|---|
| MIT | Client: `axios`, `i18next`, `prop-types`, `react`, `react-dom`, `react-i18next`, `react-router-dom`, `socket.io-client`, `vite-plugin-pwa`; server: `compression`, `cookie-parser`, `cors`, `express`, `express-mongo-sanitize`, `express-rate-limit`, `helmet`, `jsonwebtoken`, `mongoose`, `otplib`, `pdfkit`, `pino-http`, `qrcode`, `socket.io`, `zod`; Python: `fastapi`, `pytest` |
| BSD-2-Clause | Client: `@daily-co/daily-js`; server: `dotenv` |
| BSD-3-Clause | Server: `bcryptjs`; Python: `starlette`, `uvicorn`, `httpx` |
| Apache-2.0 | Client: `@huggingface/transformers`, `dexie` |
| ISC | Client: `lucide-react` |
| MIT-0 | Server: `nodemailer` |
| OFL-1.1 | Server: `@fontsource/noto-serif-telugu` |
| MIT (development dependencies) | Client: `@eslint/js`, `@tailwindcss/forms`, `@testing-library/jest-dom`, `@testing-library/react`, `@vitejs/plugin-react`, `autoprefixer`, `eslint`, `eslint-plugin-react`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `globals`, `jsdom`, `postcss`, `prettier`, `tailwindcss`, `vite`, `vitest`; server: `eslint`, `globals`, `prettier`, `supertest` |

Retain each package's bundled LICENSE/NOTICE files when distributing. The current CI does not produce or archive a lockfile-derived SBOM; transitive dependencies still need a license scan.

## Images, icons, and avatar

The repository does not bundle patient images, stock photographs, or third-party face/avatar video. The doctor avatar is an inline synthetic SVG implemented in `client/src/components/AiDoctorAvatar.jsx`; no external asset source is recorded. The PWA icons under `client/public/icons/` are local SVG assets. Their external redistribution license/ownership is not separately recorded; confirm the project copyright owner's rights before distribution.

An optional streaming-avatar URL is operator supplied (`VITE_AI_AVATAR_STREAM_URL`), public in the browser, and is not an included asset. The operator must record its source, consent/rights, provider terms, and license before enabling it.

## AI and hosted services

No trained model weights or dataset are bundled. The oral-image service is a non-model placeholder. Optional AI, Google Maps/Places, SMTP, and Daily video integrations are configured by an operator and may have separate provider terms, licenses, privacy, residency, and retention conditions. When a patient explicitly requests nearby results, their current coordinates are sent to the application server and to Google Places if that server integration is configured; if the interactive map is configured, its center is also sent to the Google Maps JavaScript API. Manual village/city/PIN searches are sent to Google Places when configured. Review Google's terms and privacy disclosures before enabling the integration. Do not send real health data to an unreviewed provider.

AI assistance was used during software development in VS Code. No AI-generated model weights, training corpus, licensed patient images, or external avatar asset are included by this disclosure.

## Release requirement

Before distribution, run license/SBOM tooling over all lockfiles and image layers, preserve notices, record exact asset source and license for any configured external avatar, and review all provider terms. This inventory is intentionally marked incomplete rather than guessing at transitive or operator-supplied licenses.
