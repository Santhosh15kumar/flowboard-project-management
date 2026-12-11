# FlowBoard Cloudflare Worker API

This directory contains the TypeScript Worker implementation of FlowBoard's project management API. It uses D1 and preserves the Angular-facing route paths and response envelopes. The combined Angular + Worker application is deployed at [https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev](https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev). The existing Express + MySQL backend remains a separate local/Docker API; the two paths do not automatically migrate or share users.

## Technology and application overview

FlowBoard includes Firebase Email/Password authentication, projects, tasks, dashboard statistics, project members and assignment, comments, and activity history. This TypeScript Worker uses D1 and `jose` to verify Firebase RS256 ID tokens. Firebase handles credential storage; the Worker never receives or stores Firebase passwords.

## Screenshots

Screenshots are not included yet; add them after manual browser capture.

## Features and API routes

- Authentication: Firebase client registration/sign-in, `POST /api/auth/provision`, and `GET /api/auth/me`.
- Health: `GET /api/health`.
- Projects: create/list/read/update/delete.
- Dashboard statistics: `GET /api/dashboard/stats`.
- Tasks: create/list/read/update/delete, search, validated filters/sorting, and pagination.
- Project members: list/add/remove with owner authorization and assignment cleanup.
- Task comments: list/create/update/delete with comment-author restrictions.
- Project activity: read activity events; related mutations log activity in the same D1 batch.

Protected endpoints require a verified Firebase ID token as a Bearer token. The Worker resolves the verified UID to the existing numeric D1 `users.id`, preserving existing owner, member, assignee, and comment-author authorization. `GET /api/auth/me` reads a profile only; `POST /api/auth/provision` creates or links a profile. The old Worker password endpoints return 410. Standard responses use `{ success, message?, data? }` with the resource shapes expected by Angular.

## Architecture

The combined Cloudflare deployment target is `../frontend/wrangler.jsonc`. Its Worker entry point is `../worker-api/src/index.ts`; it binds the Angular browser build as `ASSETS`, routes `/api` and `/api/*` through the Worker, and serves other paths from Angular static assets with SPA fallback. The D1 binding name is `DB`, matching `src/env.ts` and the repository queries. Same-origin requests need no CORS policy. The production/demo architecture is Angular + this Worker API + D1 + Firebase Authentication.

`worker-api/wrangler.jsonc` is for API-only Worker tests; it is not the combined Angular + Worker deployment target. The combined deployment uses `frontend/wrangler.jsonc`. Both configurations define the non-secret `FIREBASE_PROJECT_ID` and D1 binding; the combined config discovers `../worker-api/migrations`, while this API-only test config discovers `./migrations`.

Angular production uses the same-origin `/api` path. Its development environment and Docker stack still point to the unchanged Express/MySQL API, which does not accept Firebase ID tokens. For Firebase-authenticated local development, build Angular and run the combined Wrangler config so the browser and Worker share one origin. Express/MySQL remains a separate implementation and is not changed here.

## D1 schema

The Worker uses the six existing D1 tables in `../database/schema.d1.sql`:

- `users`: unique email, preserved nullable `password_hash`, and unique nullable Firebase UID.
- `projects`: owner relationship.
- `tasks`: project, optional assignee, status, priority, due date, and position.
- `project_members`: unique project/user membership.
- `task_comments`: task/user comment relationships.
- `activity_logs`: project/task/user event history and JSON details.

The schema includes indexes and foreign-key delete behavior. For a fresh D1 database, apply `../database/schema.d1.sql` first to create the six base tables, then apply migration `0001_firebase_auth.sql`. The migration adds a unique nullable `firebase_uid` and nullable password hash while preserving numeric IDs and existing hash values. The base schema is a bootstrap file outside the configured migrations directory.

For local Firebase-authenticated app testing, from `frontend/` initialize only the local D1 store, apply the migration locally, build Angular, then start Wrangler. The `--local` commands below affect only Wrangler's local database emulator:

```powershell
npx.cmd wrangler d1 execute flowboard-db --config .\wrangler.jsonc --local --file ..\database\schema.d1.sql
npx.cmd wrangler d1 migrations apply flowboard-db --config .\wrangler.jsonc --local
npm.cmd run build
npx.cmd wrangler dev --config .\wrangler.jsonc --local
```

The Angular development and production environment files are already configured locally for the current Firebase Web App. For another environment, configure its Angular Web App settings in the selected Angular environment and set the matching `FIREBASE_PROJECT_ID` in the active Wrangler configuration. The Worker variable is a public project identifier, not a secret. Never add a Firebase service-account key. Do not replace `--local` with `--remote` during local testing. The default `npm.cmd start`/Docker Express API path is not compatible with Firebase tokens; use the combined Worker command for this auth integration.

### Production D1 migration

Local schema setup and `migrations apply --local` do not change remote D1. Before production deployment, verify that the target database has the six base tables and inspect its migration state. For a brand-new remote database only, apply the base schema first; then apply pending migrations. The following commands use `--remote` and modify Cloudflare D1, so run them only as a separately reviewed production operation after confirming the target and backup:

```powershell
Set-Location .\frontend
npx.cmd wrangler d1 execute flowboard-db --config .\wrangler.jsonc --remote --file ..\database\schema.d1.sql
npx.cmd wrangler d1 migrations apply flowboard-db --config .\wrangler.jsonc --remote
```

Do not run the base-schema command against an existing database containing data. For an existing production database, apply only reviewed pending migrations; the local migration record does not establish remote migration status.

## Worker bindings and secrets

| Name | Kind | Required | Notes |
| --- | --- | --- | --- |
| `DB` | D1 binding | Yes | Configured by the active Wrangler file; points to FlowBoard D1 |
| `ASSETS` | Static assets binding | Combined deployment | Angular browser files; defined in frontend Wrangler config |
| `FIREBASE_PROJECT_ID` | Non-secret variable | Yes | Must match Firebase token audience/issuer and Angular Firebase project ID |

The current Angular Firebase Web App configuration is already set in the development and production environment files. For another Firebase project/environment, set its Web App configuration in the corresponding Angular environment and keep the Worker `FIREBASE_PROJECT_ID` aligned. The Worker uses the fixed Google Firebase public X.509 certificate endpoint and caches keys using the response `Cache-Control` `max-age`. It requires no service-account credential, private key, or Firebase Admin secret.

## Password hashing and Workers Free CPU

Firebase issues ID tokens. The Worker validates RS256 signature, `kid`, exact audience and issuer, UID, expiry, issued-at, and auth-time claims. Invalid tokens return 401; certificate fetch or certificate-service failures return 503. Verification does not perform a per-request revocation lookup, so Firebase's ID-token lifetime bounds revocation delay. The Worker never trusts decoded claims before signature verification.

## Build, test, and preflight

Run Worker checks from this directory:

```powershell
npm.cmd test
npm.cmd run typecheck
```

Run the Angular production build and combined Worker dry-run from `frontend/`:

```powershell
npm.cmd run build
npm.cmd test -- --watch=false
npx.cmd wrangler deploy --dry-run --config .\wrangler.jsonc
```

Run Worker tests and typecheck from this directory. Tests use local D1 only; the migration test executes the additive migration against an isolated fixture. The combined Worker is not deployed by these checks.

## Docker for local Express/MySQL

Docker remains the local Express/MySQL path and is independent of this Worker. From the repository root, configure `.env` from `.env.example`, then run:

```powershell
docker compose up --build -d
docker compose down
```

The Compose frontend is bound to host loopback port 8081. Docker image/runtime verification is separate from Worker preflight; see the root README for persistence and volume cautions.

## Deployment status and limitations

- The combined Angular + Worker application is deployed at [https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev](https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev). This is the demo URL, not an uptime guarantee.
- The current local Angular Firebase Web App configuration and Worker project ID are set. For another environment, configure the corresponding Angular Web App settings and matching Worker `FIREBASE_PROJECT_ID` without adding service-account credentials.
- D1 and MySQL are separate. MySQL users/passwords are not migrated. Existing D1 users can be linked only after Firebase verifies their email; their password hashes are preserved but Worker login no longer uses them.
- Angular's `npm start` and Docker Express/MySQL path still use the unchanged Express API and are not Firebase-token compatible; use combined Wrangler development for Firebase auth.
- Docker remains a separate local Express/MySQL path and is not the deployed architecture. Docker image/runtime validation has not been performed.

## Public API/application URL

**Live application:** [https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev](https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev)
