# FlowBoard

FlowBoard is a project management application for organizing projects, tracking work, assigning tasks, and keeping discussions and activity together. The Angular frontend and Cloudflare Worker API are deployed together at the [FlowBoard live demo](https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev). Production API requests are handled by Cloudflare Workers and stored in Cloudflare D1. A separate local/Docker execution path uses Express and MySQL; Docker deployment is not live.

## Key features

- Firebase Email/Password registration and login, Firebase ID-token sessions, profile restoration, and sign-out.
- Owner-scoped project creation, listing, editing, deletion, and detail views.
- Task CRUD with search, status/priority/assignee filters, sorting, and pagination.
- Project members added by existing user ID; removal also clears task assignments.
- Task comments with author-restricted edit/delete and project activity history.
- Dashboard counters and a recent-project list.
- Responsive Angular shell, authentication screens, project/task views, comments, members, and activity.

## Screenshots

Screenshots are not included yet.

## Technology and architecture

| Area | Local and Docker implementation | Cloudflare implementation |
| --- | --- | --- |
| Frontend | Angular 22, standalone components, TypeScript, SCSS, Signals/RxJS, Angular Router | Same Angular build served as Worker static assets |
| API | Node.js, Express 5, TypeScript, REST | Separate TypeScript Worker using `jose` and D1 |
| Database | MySQL 8 via `mysql2` | Cloudflare D1 (SQLite) |
| Authentication | Express JWT + bcrypt password verification | Firebase Email/Password; Worker verifies Firebase RS256 ID tokens |

The existing Angular development environment and Docker deployment target Express at `http://localhost:5000/api`; the production Cloudflare Angular build uses `/api` so assets and Worker API share one origin. Firebase ID tokens are accepted by the Cloudflare Worker, not by the unchanged Express backend. Use the combined local Wrangler workflow below for Firebase authentication. MySQL and D1 remain separate stores; MySQL users/passwords are not migrated to D1. Existing D1 users may link only after Firebase verifies the matching email; their numeric D1 IDs and password hashes are preserved.

The Angular development and production environment files are already configured locally with the Firebase Web App settings. These client settings are not Firebase service-account credentials. For another Firebase project or Angular environment, copy that environment's Web App configuration from Firebase Console (**Project settings → General → Your apps**) into the appropriate Angular environment configuration. Keep its `projectId` consistent with the Worker `FIREBASE_PROJECT_ID`. Never put a service-account JSON file, private key, or other server credential in Angular source or environment files.

### Authentication and email verification

The production/demo path uses Firebase Email/Password authentication. Registration creates a Firebase account and sends an email-verification link. The Worker accepts only a verified Firebase ID token, then provisions or links the user's numeric application profile in D1. Angular sends the ID token with API requests; the Worker verifies it and applies the existing project/resource authorization rules. The local Express/MySQL backend retains its separate JWT and bcrypt authentication and does not accept Firebase ID tokens.

### Repository layout

```text
backend/                 Express + MySQL API
database/schema.sql      MySQL schema dump (contains DROP statements)
database/schema.d1.sql   D1 schema for six application tables
frontend/                Angular app, Docker/Nginx config, Cloudflare asset config
worker-api/              Cloudflare Worker API, D1 access, tests
cloudflare-poc/          Isolated password-hashing benchmark (not production auth)
compose.yaml             Local Docker services: frontend, backend, MySQL
```

## Prerequisites

- Node.js and npm compatible with the installed Angular and Worker toolchains.
- MySQL 8 for local Express development, or Docker Engine/Desktop with Compose support.
- For Cloudflare setup: a Cloudflare account with Workers and D1 available, Wrangler CLI (included in the frontend/Worker project dependencies), and the existing `flowboard-db` D1 database.

## Local development: Express + MySQL

### 1. Create the database

The MySQL dump targets `flowboard_db` but does not create it:

```powershell
mysql -u root -p -e "CREATE DATABASE flowboard_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
cmd /c "mysql -u root -p flowboard_db < database\schema.sql"
```

`database/schema.sql` contains `DROP TABLE IF EXISTS` statements. Import it only into a fresh database or after taking a backup; importing it into an existing database drops and recreates its tables.

### 2. Configure and run the backend

Create `backend/.env` locally and provide the variables listed below. Keep the file private and untracked.

```powershell
Set-Location .\backend
npm.cmd ci
notepad .env
npm.cmd run dev
```

| Backend variable | Required | Default/meaning |
| --- | --- | --- |
| `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Yes | MySQL connection credentials and database |
| `JWT_SECRET` | Yes | JWT signing key |
| `DB_HOST` | No | `localhost` |
| `DB_PORT` | No | `3306` |
| `PORT` | No | `5000` |
| `JWT_EXPIRES_IN` | No | `1h` |

The backend checks the MySQL connection before listening. Health endpoint: `GET http://localhost:5000/api/health`.

### 3. Run the frontend

In another PowerShell window:

```powershell
Set-Location .\frontend
npm.cmd ci
npm.cmd start
```

Open `http://localhost:4200`. The development environment points to the local Express API at `http://localhost:5000/api`.

Firebase authentication in the Angular client uses Firebase ID tokens, which the unchanged Express API does not validate. Use the combined local Wrangler flow in the Cloudflare section below for authenticated Angular development; the Express API remains available for its existing clients and local/MySQL verification.

## Docker setup (local only)

Copy `.env.example` to `.env` and replace every placeholder with strong, unique values. Keep `.env` private. `API_BASE_URL=/api` makes the browser use the same-origin Nginx proxy.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
docker compose up --build -d
```

Open `http://localhost:8081`. The unprivileged Nginx container listens on 8080; Compose binds it to host loopback port 8081. Nginx serves Angular, proxies `/api/` to Express, and applies the Angular SPA fallback. Backend and MySQL ports are not published. MySQL persists in the named `mysql_data` volume; the initialization script runs only when MySQL initializes an empty data directory. This local Docker path is separate from the live Cloudflare demo and uses Express/MySQL authentication. Docker runtime validation has not been performed, so do not treat this configuration as a verified live deployment.

Safe lifecycle commands:

```powershell
docker compose stop
docker compose start
docker compose down
```

`docker compose down -v` deletes the named database volume and its data. Do not run it when you need to preserve the database. Docker image build and runtime verification have not been performed.

## Cloudflare architecture and configuration

`frontend/wrangler.jsonc` is the combined Angular + Worker deployment target used by the live demo. Use it for the combined local Wrangler workflow and Cloudflare deployment; `worker-api/wrangler.jsonc` is an API-only Worker configuration for Worker testing, not the combined application target:

- `main` points to `../worker-api/src/index.ts`.
- `assets.directory` points to Angular's `dist/flowboard/browser` output, with SPA fallback enabled.
- `/api` and `/api/*` run through the Worker; other paths are served as static assets.
- `ASSETS` is the static asset binding and `DB` is the D1 binding expected by `worker-api/src/env.ts`.
- Angular production API base URL is `/api`; no cross-origin API request or CORS setup is needed for this deployment.

The combined configuration's `FIREBASE_PROJECT_ID` is a non-secret Worker variable and must match the Firebase Web App project ID. The Worker needs the `DB` D1 binding, the combined deployment also needs the `ASSETS` binding, and no Firebase service-account secret is required. The Worker verifies Firebase ID tokens using Google's public signing certificates.

### D1 schema and migrations

`database/schema.d1.sql` defines the six application tables: `users`, `projects`, `tasks`, `project_members`, `task_comments`, and `activity_logs`, with indexes and foreign-key relationships. For a brand-new D1 database, apply this base schema first, then apply `worker-api/migrations/0001_firebase_auth.sql` to add Firebase UID mapping while preserving numeric user IDs and existing hashes. The base schema is a bootstrap file, not part of the configured migrations directory.

For a brand-new **local** Wrangler D1 database, run these commands from `frontend/`. Both database commands explicitly use `--local` and affect only Wrangler's local emulator:

```powershell
Set-Location .\frontend
npx.cmd wrangler d1 execute flowboard-db --config .\wrangler.jsonc --local --file ..\database\schema.d1.sql
npx.cmd wrangler d1 migrations apply flowboard-db --config .\wrangler.jsonc --local
npm.cmd run build
npx.cmd wrangler dev --config .\wrangler.jsonc --local
```

These commands run the Angular production bundle and API through local Wrangler on one origin. The schema command initializes the local database; the migration command applies the Firebase migration locally. Local migration status says nothing about production D1. Do not replace `--local` with `--remote` during local development. Express/MySQL code and data remain untouched.

For a **new remote production D1 database**, first confirm the target database is empty and apply the base schema, then apply the migration. For an existing production database, verify that its base tables are present and review the migration state before applying only pending migrations. These `--remote` commands modify Cloudflare D1 and must be run as a separately reviewed production operation, not as part of local setup:

```powershell
Set-Location .\frontend
npx.cmd wrangler d1 execute flowboard-db --config .\wrangler.jsonc --remote --file ..\database\schema.d1.sql
npx.cmd wrangler d1 migrations apply flowboard-db --config .\wrangler.jsonc --remote
```

Do not run the base-schema command against a database containing data. Back up and confirm the target before any remote migration. A local `--local` migration never applies the production migration.

### Cloudflare variables and secret

| Binding/variable | Type | Purpose |
| --- | --- | --- |
| `DB` | D1 binding | Existing FlowBoard D1 database |
| `ASSETS` | Worker assets binding | Angular browser build |
| `FIREBASE_PROJECT_ID` | Required public Worker variable | Firebase token audience/issuer; must match the Angular Firebase project ID |

Firebase Web App configuration is already set in the current Angular development and production environment files. To use a different project, configure the selected Angular environment and set the matching non-secret `FIREBASE_PROJECT_ID` in the active Worker Wrangler configuration. Do not include service-account credentials. Existing Express JWT settings in its `.env` are separate and are not used by the Worker.

### Cloudflare build and deployment commands

From `frontend/`:

```powershell
npm.cmd run build
npx.cmd wrangler deploy --dry-run --config .\wrangler.jsonc
```

The combined deployment command targets `frontend/wrangler.jsonc`; run it from `frontend/` after the production build, D1 schema/migration review, and deployment approval:

```powershell
npx.cmd wrangler deploy --config .\wrangler.jsonc
```

The production URL is [https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev](https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev). This documents the deployed demo target; it is not an uptime guarantee.

## API overview

Express keeps its existing `/api/auth/register` and `/api/auth/login` routes. The Firebase Worker uses Firebase client registration/sign-in followed by the Worker routes below. Protected Worker routes require a verified Firebase ID token as a Bearer token.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Public health check |
| `POST` | `/auth/provision` | Create/link the D1 profile after verified Firebase authentication |
| `GET` | `/auth/me` | Read the existing Firebase UID-mapped numeric D1 profile |
| `GET` | `/dashboard/stats` | Dashboard counters |
| `GET`, `POST` | `/projects` | List/create projects |
| `GET`, `PUT`, `DELETE` | `/projects/:id` | Read/update/delete project |
| `GET`, `POST` | `/projects/:id/members` | List/add members by existing `user_id` |
| `DELETE` | `/projects/:id/members/:userId` | Remove member |
| `GET`, `POST` | `/projects/:id/tasks/:taskId/comments` | List/add comments |
| `PUT`, `DELETE` | `/projects/:id/tasks/:taskId/comments/:commentId` | Edit/delete own comment |
| `GET` | `/projects/:id/activity` | Read project activity |
| `GET`, `POST` | `/projects/:projectId/tasks` | List/create tasks; list supports search, filters, sort, pagination |
| `GET`, `PUT`, `DELETE` | `/tasks/:id` | Read/update/delete task |

Responses use `{ success, message?, data? }`. Project operations and related resources are owner-scoped. Task statuses are `todo`, `in_progress`, `done`; priorities are `low`, `medium`, `high`.

## Tests, builds, and preflight

Frontend (Angular production build and unit tests):

```powershell
Set-Location .\frontend
npm.cmd run build
npm.cmd test -- --watch=false
npx.cmd wrangler deploy --dry-run --config .\wrangler.jsonc
```

Worker API (local D1 test emulator and TypeScript):

```powershell
Set-Location .\worker-api
npm.cmd test
npm.cmd run typecheck
```

The commands above run the frontend unit tests/build and Worker tests/typecheck. The Worker test suite uses an isolated local D1 test database and synthetic RS256 fixtures; it does not require Firebase secrets or remote D1. The repository has unit tests but no automated end-to-end browser test suite. Manual browser verification is separate from these commands.

## Security and known limitations

- Local/Docker Express credentials belong in ignored `.env`. Firebase API web config and project ID are public identifiers, not service-account credentials. No Firebase service-account private key is needed or included.
- MySQL and D1 accounts are separate. Existing MySQL users/password hashes are not migrated.
- Project members can be added only by an existing numeric user ID; there is no user search or invitation flow.
- Firebase ID-token signature and standard claims are validated by the Worker; D1 authorization continues to use numeric user IDs. Offline token verification does not immediately detect revocation; the short Firebase ID-token lifetime bounds the exposure.
- The default Angular `npm start` and Docker frontend use Express and are not compatible with Firebase ID tokens. For Firebase authentication, use the combined local Wrangler workflow or the live Cloudflare demo.
- Docker image/runtime validation has not been performed. The Cloudflare demo is deployed, but no uptime guarantee is made.

## Public application URL

**Live demo:** [https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev](https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev)
