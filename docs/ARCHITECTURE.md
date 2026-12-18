# Rebunar architecture map

This document describes the current repository layout as inspected on 2026-12-18.
It is a navigation guide, not a claim that every legacy file is unused.

## Main application entry

- `frontend/index.html` is the Vite frontend entry document.
- `frontend_routes.py` serves the production build at `/new`; the site root `/` still serves a separate legacy frontend from the repository root.
- `frontend/app/app.js` initializes the application, imports feature screens and styles, sets up authentication, navigation, presence, theme, and Matrix callbacks.
- `frontend/app/router.js` contains route registration, navigation, and route subscriptions.
- `frontend/layout/shell.js` creates the shared application shell and header.
- `frontend/layout/navigation.js` initializes navigation controls.

## Frontend layers

### Shared infrastructure

- `frontend/shared/api/client.js`: shared HTTP request client.
- `frontend/shared/avatar.js` and `avatar.css`: shared avatar rendering.
- `frontend/shared/theme.js`: theme initialization.
- `frontend/infrastructure/matrix/`: Matrix client, connection, messages, API and SSO integration.

### Feature modules

Each feature is grouped under `frontend/features/<feature>/`. The current feature folders include:

- `auth`: authentication API, session, view and styles.
- `home`: home screen.
- `profile`: profile API, view, enhancements and styles.
- `messages`: chat API, view and styles.
- `reader`: reader view and styles.
- `communities`: community view and styles.
- `favorites`: favorites view and styles.
- `ecosystem`: ecosystem view and styles.
- `settings`: settings view and styles.
- `statistics`: statistics API, presence, view and styles.
- `users`: users API, list, public profile and styles.

Feature views should call their feature API module or the shared API client rather than duplicating HTTP request handling.

## Backend

- `server.py` contains the Flask application, SQLite connection and schema initialization, plus remaining reader studio/mutation, authentication, users, and profile routes. Message endpoints are registered from `message_routes.py`.
- Reader public catalog endpoints live in `reader_public_routes.py`; reading progress endpoints live in `reader_progress_routes.py`; shared reader helpers live in `reader_helpers.py`.
- The backend is partially modularized, but `server.py` remains the application entry point and still contains several route groups. Further extraction into blueprints and isolated database/migration modules is future work.
- Database schema changes must be reviewed carefully. Do not drop or rewrite production tables as part of a cosmetic or structural refactor. Use explicit, backed-up, versioned migrations.

## Build and deployment

- Root `package.json` defines Vite development and build scripts.
- `vite.config.js` configures the frontend build.
- `.github/workflows/ci.yml` builds the frontend, uploads the build assets and backend modules to the PythonAnywhere app, reloads the web app, then runs production visual checks.
- `.github/workflows/publish-android.yml` handles Android packaging/release.
- A successful build is not sufficient by itself: confirm the deployment step and production checks before treating a website update as live.

## Safe refactoring rules

1. Preserve the current UI and API behavior unless a change is explicitly requested.
2. Before moving a module, inspect all imports and dynamic references.
3. Do not delete legacy files solely because they are not imported by the current app entry; verify direct routes, deployment scripts, and external links first.
4. Keep database migrations separate from normal application startup.
5. Refactor in small commits, run the build and available tests after each step, and verify the deployed site and Android package separately.
6. Remove obsolete scripts from `package.json` only after confirming they are not used by CI, local workflows, or developer instructions.

## Known audit findings (2026-12-18)

- `server.py` was 1,373 lines at the latest inspection and still mixes several backend domains.
- The reader, messages, and profile CSS files are large and need selector/dependency mapping before splitting.
- The repository still contains a root-level legacy frontend (`index.html`, `communities.js`, `rebunar-home.js`, `rebunar.css`, and `rebunar-blood.css`). Its `index.html` is about 93 KB / 4,230 lines and contains its own inline screens and API calls; `/` still serves it, while `/new` serves the current Vite application. Do not redirect or delete the legacy entry until its remaining functionality has been mapped and a migration decision is made.
- `frontend/assets/rebunar-logo.svg` and `frontend/public/rebunar-logo.svg` have identical Git blob contents. The root `rebunar_avatar.png` and `frontend/public/rebunar_avatar.png` are also identical. Keep both copies until all import, URL, and Android packaging references are verified: the root avatar is copied into the Android package by CI, while the `frontend/public` avatar is referenced as the Vite favicon.
- The unused `frontend/features/games/` placeholder screen is not imported by the current application and has no registered route; its view and stylesheet are removed in this cleanup.
- The top-level `game/` directory is not present in the repository tree at this audit; this cleanup does not claim to remove that prototype.
- `rebunar_full_code.txt` is an unreferenced historical code snapshot, not an application or build input; it is removed in this cleanup. The `backup/main-before-cleanup-2026-12-16` branch preserves an earlier repository snapshot.
- Automated tests are organized under `tests/reader`, `tests/communities`, `tests/security`, `tests/messages`, `tests/profile`, `tests/android`, and `tests/frontend`; the production visual smoke test is `tests/visual/screenshot.mjs`.
