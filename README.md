# FlowBoard

FlowBoard is a full-stack project management application for organizing projects, tracking tasks, assigning work, and keeping project discussions and activity in one place. The repository contains an Angular single-page application, an Express REST API, and a MySQL schema.

The application is designed for local development. No production deployment is configured or claimed by this repository.

## Implemented features

- Account registration and login with JWT authentication and session restoration.
- Owner-scoped project listing, creation, editing, and deletion.
- Project detail views with task listing, creation, editing, and deletion.
- Task search, status/priority/assignee filters, sorting, and pagination.
- Task statuses (`todo`, `in_progress`, `done`) and priorities (`low`, `medium`, `high`).
- Task assignment to the project owner or an existing project member, including clearing an assignment.
- Project member listing, adding by existing user ID, and removal. Removal also unassigns that member's tasks in the backend.
- Task comments with add, edit, and delete operations.
- Project activity history for task, comment, and project-member events.
- Dashboard counters for projects, tasks, task statuses, and overdue tasks, plus a recent project list.
- Responsive authenticated application shell and login/registration screens.

## Technology stack

| Area | Technology |
| --- | --- |
| Frontend | Angular 22, standalone components, TypeScript, Angular Router, SCSS, Signals, RxJS, Reactive Forms |
| Backend | Node.js, Express 5, TypeScript, REST APIs |
| Database | MySQL 8, `mysql2` connection pool |
| Authentication | JWT (`jsonwebtoken`), password hashing with `bcrypt` |
| Frontend tests | Angular CLI unit-test builder with Vitest and jsdom |

## Architecture

- **Angular frontend:** Feature-based standalone components. Core authentication, guards, API configuration, and the JWT interceptor are separated from feature pages and shared models.
- **Express backend:** Routes mount controllers, which call services for validation, authorization, and database operations. Requests and responses use JSON envelopes with a `success` property and optional `message`/`data`.
- **MySQL database:** Relational tables model users, owned projects, tasks, memberships, task comments, and project activity. Foreign keys enforce relationships and define delete behavior.

## Repository structure

```text
flowboard-project-management/
|-- backend/
|   `-- src/
|       |-- config/        # MySQL connection pool
|       |-- controllers/   # HTTP request/response handlers
|       |-- middleware/    # JWT authentication
|       |-- routes/        # Auth, project, task, dashboard routes
|       |-- services/      # Business rules and database operations
|       `-- types/         # Backend request, entity, and activity types
|-- database/
|   `-- schema.sql         # MySQL table definitions and constraints
|-- docs/                  # Reserved for project documentation
`-- frontend/
    `-- src/app/
        |-- core/          # API config, auth, guards, interceptor
        |-- features/      # Auth, dashboard, projects, tasks, comments, activity
        |-- layout/        # Authenticated application shell
        `-- shared/        # Shared models and reusable UI
```

## Prerequisites

- Node.js and npm. The repository does not declare a minimum Node.js version; the frontend package metadata specifies npm 9.8.1.
- MySQL 8 and the MySQL command-line client (`mysql`).
- PowerShell for the commands below, or equivalent commands for your operating system.

## Local setup

Run commands from the repository root unless noted otherwise.

### 1. Create and initialize the database

The schema file is a MySQL dump for `flowboard_db`; it does not create the database itself. Create a fresh database, then import the schema:

```powershell
mysql -u root -p -e "CREATE DATABASE flowboard_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
cmd /c "mysql -u root -p flowboard_db < database\schema.sql"
```

The schema contains `DROP TABLE IF EXISTS` statements. Importing it into a database with existing FlowBoard data will drop and recreate those tables. Back up any data you need and use a fresh database for initial setup.

### 2. Configure and start the backend

Create `backend/.env` if it does not already exist, then add the variables shown below with values for your local MySQL setup. Keep real credentials and signing secrets in the ignored `.env` file; do not commit them.

```powershell
Set-Location .\backend
npm.cmd ci
if (-not (Test-Path .env)) { New-Item -ItemType File .env | Out-Null }
notepad .env
npm.cmd run dev
```

Backend environment variables read by the source:

| Variable | Required | Behavior |
| --- | --- | --- |
| `DB_USER` | Yes | MySQL user used by the connection pool. |
| `DB_PASSWORD` | Yes | Password for that MySQL user. |
| `DB_NAME` | Yes | Database name; use `flowboard_db` for the schema above. |
| `JWT_SECRET` | Yes | Secret used to sign and verify JWTs. |
| `DB_HOST` | No | Defaults to `localhost`. |
| `DB_PORT` | No | Defaults to `3306`. |
| `PORT` | No | API port; defaults to `5000`. |
| `JWT_EXPIRES_IN` | No | JWT lifetime; defaults to `1h`. |

For a local configuration, the file has this shape (replace placeholders; do not use these placeholder values as credentials):

```dotenv
PORT=5000
DB_HOST=localhost
DB_PORT=3306
DB_USER=your_mysql_user
DB_PASSWORD=your_local_mysql_password
DB_NAME=flowboard_db
JWT_SECRET=replace_with_a_long_random_secret
JWT_EXPIRES_IN=1h
```

The backend loads `.env` from its working directory via `dotenv/config`. The server checks its MySQL connection before listening. The API health check is `GET http://localhost:5000/api/health`.

### 3. Install and start the frontend

In a second PowerShell window:

```powershell
Set-Location C:\Users\GOD\flowboard-project-management\frontend
npm.cmd ci
npm.cmd start
```

The Angular development server uses `http://localhost:4200` by default. The frontend API base URL is currently configured in source as `http://localhost:5000/api`; there is no frontend environment-variable override in the current configuration.

Register a user through the application, then sign in. The backend does not include seed-user creation in the setup scripts.

## Authentication and authorization

- Registration and login return a user and JWT in the API response envelope.
- The frontend stores the token in `sessionStorage` under `flowboard_access_token`, attaches it as a Bearer token to API requests, and validates a stored session through `GET /api/auth/me` on application startup.
- The backend hashes passwords with bcrypt and validates JWTs through authentication middleware.
- Project operations and related task, comment, activity, and membership services are scoped to the authenticated project owner. Project member management is owner-only.
- Task assignment accepts the project owner or an existing project member. Removing a member clears their task assignments.
- Comment edit and delete operations are restricted to the comment author, in addition to the backend's project authorization checks.
- Project membership creation accepts an existing `user_id`. There is no user-directory search or email invitation endpoint, so users must obtain a valid FlowBoard user ID separately.

## API endpoints

Base URL for local development: `http://localhost:5000/api`. Unless noted, endpoints below require a Bearer JWT. Error responses generally use `{ "success": false, "message": "..." }`.

| Method | Path | Purpose / request data |
| --- | --- | --- |
| `GET` | `/health` | Public API health check. |
| `POST` | `/auth/register` | Public. Body: `{ name, email, password }`. |
| `POST` | `/auth/login` | Public. Body: `{ email, password }`. |
| `GET` | `/auth/me` | Current authenticated user. |
| `GET` | `/dashboard/stats` | Dashboard counters: `totalProjects`, `totalTasks`, `todoTasks`, `inProgressTasks`, `completedTasks`, `overdueTasks`. |
| `GET` | `/projects` | List projects owned by the authenticated user. |
| `POST` | `/projects` | Create project. Body uses `name` and optional `description`. |
| `GET` | `/projects/:id` | Retrieve one owned project. |
| `PUT` | `/projects/:id` | Update project `name` and/or `description`. |
| `DELETE` | `/projects/:id` | Delete an owned project. |
| `GET` | `/projects/:id/members` | List project members. |
| `POST` | `/projects/:id/members` | Add an existing user. Body: `{ user_id }`. |
| `DELETE` | `/projects/:id/members/:userId` | Remove a project member. |
| `GET` | `/projects/:id/tasks/:taskId/comments` | List task comments. |
| `POST` | `/projects/:id/tasks/:taskId/comments` | Add comment. Body: `{ content }`. |
| `PUT` | `/projects/:id/tasks/:taskId/comments/:commentId` | Edit comment. Body: `{ content }`. |
| `DELETE` | `/projects/:id/tasks/:taskId/comments/:commentId` | Delete comment. |
| `GET` | `/projects/:id/activity` | Retrieve project activity events. |
| `GET` | `/projects/:projectId/tasks` | List project tasks. Supports `search`, `status`, `priority`, `assigned_to`, `sortBy`, `sortOrder`, `page`, and `limit`. |
| `POST` | `/projects/:projectId/tasks` | Create task with supported title, description, priority, assignee, due date, and optional position fields. Status defaults to `todo`. |
| `GET` | `/tasks/:id` | Retrieve an individual task. |
| `PUT` | `/tasks/:id` | Update supported task fields, including status and `assigned_to` (nullable). |
| `DELETE` | `/tasks/:id` | Delete an individual task. |

Task list status values are `todo`, `in_progress`, and `done`; priority values are `low`, `medium`, and `high`. Sort fields accepted by the list route are `created_at`, `due_date`, `priority`, and `title`, with `ASC` or `DESC` order. Pagination defaults to page 1 and limit 10; the backend allows limits up to 100. Successful endpoint data is wrapped in the standard envelope, with resource-specific shapes such as `{ data: { projects } }`, `{ data: { tasks, pagination } }`, `{ data: { comments } }`, and `{ data: { members } }` where applicable.

## Database entities

`database/schema.sql` defines these tables:

- **`users`**: account name, unique email, password hash, and timestamps.
- **`projects`**: project name and description, owner foreign key, and timestamps.
- **`tasks`**: project foreign key, title/description, status, priority, optional assignee and due date, position, and timestamps.
- **`project_members`**: project/user membership, unique per pair, with `admin` or `member` role and join time.
- **`task_comments`**: task/user foreign keys, comment content, and timestamps.
- **`activity_logs`**: project and optional task/user references, action type, JSON details, and creation time.

The schema uses foreign-key delete rules, including cascading project/task data deletion and setting deleted task assignees to `NULL`.

## Testing and builds

Run frontend commands from `frontend/`:

```powershell
npm.cmd test -- --watch=false
npm.cmd run build
```

Run backend type checking/build commands from `backend/`:

```powershell
npm.cmd run typecheck
npm.cmd run build
```

The frontend test runner is configured through Angular CLI and Vitest. The backend package currently defines typecheck/build scripts but no test script.

## Current limitations

- No production deployment configuration or hosted service URLs are included.
- Project members can be added only when the operator already knows their numeric FlowBoard user ID; user search and email invitations are not implemented.
- Task management currently uses a task list and forms. A Kanban board and drag-and-drop task reordering are not implemented in the frontend.
- The frontend API base URL is fixed to the local backend URL in source configuration.
- The checked-in SQL schema is a dump containing table drops; it is for initial setup/reset and is not a non-destructive migration system.
