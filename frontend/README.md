# FlowBoard Angular frontend

FlowBoard is a responsive project management application for projects, tasks, team assignments, comments, and activity history.

**Live demo:** [https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev](https://flowboard-frontend.vasanthamanisanthoshkumar15.workers.dev)

## Production and local architectures

- **Production/demo:** Angular static assets and the TypeScript Cloudflare Worker API are served together by the Worker. The Worker stores application data in Cloudflare D1; Firebase Authentication handles email/password identity and email verification.
- **Local Docker:** Angular is served by unprivileged Nginx and `/api/` is proxied to the Express 5 API, which uses MySQL. This is a separate execution path with a different authentication implementation. Express does not accept the Firebase ID tokens used by the production Angular authentication flow. Docker deployment is not live, and its container build/runtime has not been validated.

The combined Cloudflare deployment configuration is `frontend/wrangler.jsonc`; `worker-api/wrangler.jsonc` is for API-only Worker testing. The combined configuration serves the Angular browser build, routes `/api` requests to the Worker entry point, and enables SPA fallback. Production Angular API requests use same-origin `/api`.

## Authentication

Registration and login use Firebase Email/Password. Registration sends an email-verification link. The Angular app obtains Firebase ID tokens and sends them to the Worker. The Worker verifies the token, requires a verified email, and maps the Firebase UID to a numeric D1 user profile. Resource authorization continues to use that numeric application identity. Firebase web configuration is public client configuration; never put service-account credentials or private keys in frontend files.

## Local development

Install frontend dependencies and start Angular:

```powershell
npm.cmd ci
npm.cmd start
```

This standard Angular development server targets the local Express API configured in the development environment. It is not the Firebase-authenticated Worker workflow. For the combined Worker + Angular + local D1 setup, first initialize a brand-new local D1 database from the repository root as documented in the root README, then run from `frontend/`:

```powershell
npm.cmd run build
npx.cmd wrangler dev --config .\wrangler.jsonc --local
```

Do not apply the base schema again to an initialized database. Local Wrangler commands must use `--local`; production D1 is separate.

## Docker (local only)

From the repository root, copy `.env.example` to `.env`, replace the placeholders with unique values, then run:

```powershell
docker compose up --build -d
```

Open `http://localhost:8081`. Compose publishes only the frontend on host loopback. Nginx proxies API paths to Express; MySQL data uses a named persistent volume. `docker compose down` stops and removes the containers while retaining the named volume. `docker compose down -v` deletes that database volume and its data. Docker runtime validation has not been performed.

The Compose template includes `MYSQL_ROOT_PASSWORD`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, `JWT_SECRET`, `JWT_EXPIRES_IN`, and `API_BASE_URL`. These configure the local Docker/Express path. Do not commit `.env` or put secrets in frontend configuration.

## Firebase and Worker configuration

For another Firebase environment, configure the Firebase Web App's `apiKey`, `authDomain`, `projectId`, and `appId` in the selected Angular environment file. Set the same project ID as the non-secret `FIREBASE_PROJECT_ID` in the active Wrangler configuration. The Worker uses the `DB` D1 binding; the combined deployment also uses `ASSETS`. Do not add service-account keys. The current environment configuration is local project configuration and should be checked before sharing a source snapshot.

## Checks

Run commands from `frontend/`:

```powershell
npm.cmd test -- --watch=false
npm.cmd run build
npx.cmd wrangler deploy --dry-run --config .\wrangler.jsonc
```

The frontend has unit tests; this repository does not include an automated browser end-to-end test suite. A successful build or dry run does not prove live service health or provide an uptime guarantee.

## Known limitations

- The local Express/MySQL and Cloudflare Worker/D1 data stores are separate; user records and passwords are not automatically migrated between them.
- Project member addition uses an existing numeric user ID; there is no member search or invitation flow.
- Docker is for local testing only and is not the live production architecture.
