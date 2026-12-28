# Krikbuzz Live — Project Walkthrough

This guide explains the repository, how the application runs, how its main features work, and what to show in a project presentation. It describes the implementation currently in the codebase; the PRD and task tracker also contain planned work that may not be implemented yet.

## 1. What the project does

Krikbuzz Live is a real-time cricket match centre built around one seeded match, `demo` (India versus Pakistan). The API owns the match data and scoring rules. PostgreSQL stores the persistent state, Express exposes HTTP APIs, and a WebSocket server sends live events to browsers. The Next.js web app displays the match and lets signed-in fans use predictions, chat, and Ask the Match.

The backend starts a ball simulator when it starts. It generates deliveries about every three seconds, persists each one, updates the innings score, broadcasts the ball, and requests AI commentary asynchronously. The simulator now stops after 20 legal overs (120 legal balls). A wide or no-ball does not count toward those 120 legal balls.

## 2. Technology and repository map

This is a pnpm workspace monorepo:

```text
krikbuzz/
├── apps/
│   ├── api/                 Express API, WebSocket server, Prisma schema and migrations
│   └── web/                 Next.js match-centre UI
├── docs/                    Product requirements, architecture, rules, task list, this guide
├── infra/                   Local PostgreSQL Docker Compose configuration
├── packages/shared/         Reserved workspace package; currently has no source files
├── package.json             Root scripts for starting apps and building the workspace
└── pnpm-workspace.yaml      Declares apps/* and packages/* as workspace members
```

### Root files

- `package.json` names the workspace and provides `dev:api`, `dev:web`, and `build`.
- `pnpm-lock.yaml` locks dependency versions for reproducible installs.
- `pnpm-workspace.yaml` makes each app a pnpm workspace package.
- `infra/docker-compose.yml` runs a local PostgreSQL 17 container with a named volume so database data survives container restarts.

### Documentation files

- `docs/PRD.md` describes intended users, features, API expectations, and acceptance criteria.
- `docs/ARCHITECTURE.md` describes the intended modular-monolith design and data/event flows.
- `docs/RULES.md` records invariants such as legal-ball scoring, persistence-before-broadcast, and server-side authorization.
- `docs/TASKS.md` tracks planned implementation and verification work. Its checklists are not automated test results.

## 3. How to run it locally

Requirements: Node.js 20+, pnpm 10, and Docker.

1. Install dependencies from the repository root:

   ```bash
   pnpm install
   ```

2. Create API and web environment files based on the examples if they exist in your checkout. The API needs at least `DATABASE_URL` and a `JWT_SECRET` of 16 or more characters. The browser can use the default API and WebSocket URLs (`http://localhost:4000` and `ws://localhost:4000`), or configure `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL`.

3. Start local PostgreSQL:

   ```bash
   docker compose -f infra/docker-compose.yml up -d
   ```

   The local container is configured with database `krikbuzz`, username `krikbuzz`, password `krikbuzz_dev`, and port `5432`. These are development credentials, not production credentials.

4. Apply migrations and seed the demo match:

   ```bash
   pnpm --filter @krikbuzz/api db:migrate
   pnpm --filter @krikbuzz/api db:seed
   ```

5. In separate terminals, start the API and web app:

   ```bash
   pnpm dev:api
   pnpm dev:web
   ```

6. Visit `http://localhost:3000`. The API is at `http://localhost:4000`; its health endpoint is `GET /api/health`.

The API connects to the database before it begins listening. Once listening, it starts the demo simulator automatically. `Ctrl+C` triggers simulator shutdown and disconnects Prisma. To stop only the database container, run `docker compose -f infra/docker-compose.yml down`; adding `-v` also removes the persisted local database volume.

Useful development commands:

```bash
pnpm build
pnpm --filter @krikbuzz/api build
pnpm --filter @krikbuzz/web build
pnpm --filter @krikbuzz/api db:generate
pnpm --filter @krikbuzz/api db:studio
pnpm --filter @krikbuzz/web lint
```

## 4. Backend tour

The backend is organized as a modular monolith: one Node.js process, with code grouped by responsibility rather than split into separately deployed services.

### Startup and shared configuration

- `apps/api/src/index.ts` is the process entry point. It connects Prisma, creates the HTTP server and WebSocket server, accepts WebSocket upgrades only on `/ws`, validates `matchId` and `since`, sets up reconnect catch-up, starts the HTTP listener, and starts the simulator. It also handles `SIGINT` and `SIGTERM`.
- `apps/api/src/app.ts` creates the Express app, installs Helmet, CORS, JSON parsing, and cookie parsing, then mounts the health, authentication, and match routes.
- `apps/api/src/config/env.ts` validates environment variables with Zod when the API loads. Invalid required configuration causes startup to fail rather than silently proceeding.
- `apps/api/src/config/database.ts` creates the shared Prisma client and adjusts Prisma logging for development versus other environments.
- `apps/api/tsconfig.json` enables strict TypeScript checking and emits API JavaScript into `dist`.

### Authentication and authorization

Files in `apps/api/src/modules/auth/`:

- `auth.routes.ts` maps `/signup`, `/login`, `/refresh`, and `/logout` to controllers.
- `auth.validation.ts` defines Zod schemas for signup and login. Signup requires a trimmed name, valid email, and password of at least eight characters.
- `auth.controller.ts` validates incoming bodies, selects HTTP status codes, and sets or clears the `refresh_token` HTTP-only cookie. Access tokens are returned in JSON.
- `auth.service.ts` implements account creation, login, refresh rotation, and logout. Passwords are bcrypt-hashed. Refresh tokens are stored as SHA-256 hashes, not plaintext.
- `token.service.ts` creates short-lived JWT access tokens and random refresh tokens, hashes refresh tokens, and computes refresh expiry.

Middleware in `apps/api/src/middlewares/`:

- `authenticate.ts` checks the Bearer access token, verifies it with `JWT_SECRET`, and puts the user ID and role in `res.locals.auth`.
- `authorize.ts` rejects requests unless the authenticated role is `ADMIN`.

The match routes put authentication on prediction creation, chat, Ask the Match, and simulator control. Simulator control additionally uses the admin authorization middleware. Match reading and leaderboard routes are public in the current routing code.

### Match scoring and simulator

Files in `apps/api/src/modules/matches/`:

- `scoring.engine.ts` is the pure scoring calculation. A delivery's total is batter runs plus extras. Wides and no-balls are illegal; other configured extras count as legal. Legal balls determine overs and run rate.
- `delivery.service.ts` applies the scoring engine and writes the new ball and updated innings in a Prisma transaction. It locks the match row while assigning a match-wide sequence number, calculates the over and delivery positions, and returns the persisted ball and new scoreboard.
- `simulator.service.ts` chooses randomized delivery outcomes and feeds them through `recordDelivery`. The current random model produces wides, no-balls, common run outcomes, and occasional wickets. After persistence, it broadcasts the ball, triggers prediction evaluation, and requests commentary without waiting for the AI call. It stops after 120 legal balls.
- `match.service.ts` reads matches and computes display overs and run rate from persisted innings state. It also fetches ball history using the exclusive `seq > since` cursor.
- `match.controller.ts` implements the HTTP handlers for listing matches and fetching ball history, including validation of the `since` query value.
- `match.routes.ts` connects match, prediction, leaderboard, chat, Ask the Match, and simulator-control endpoints to their handlers and middleware.

### Realtime updates

- `websocket.service.ts` maintains in-memory sets of connected clients by match and sends `ball`, `commentary`, and `chat` events. During reconnect catch-up, it buffers live balls so they can be sent after persisted missed balls.
- `index.ts` handles the WebSocket handshake. A client connects to `/ws?matchId=demo&since=<last-sequence>`. The server subscribes it, reads persisted balls after that sequence, sends those in order, then flushes buffered live events without duplicates.

The database is the source of truth: the simulator persists a delivery before calling the broadcast service. WebSocket connections themselves are in-memory, so this is a single-process implementation rather than a horizontally scaled pub/sub setup.

### Predictions, leaderboard, chat, and match questions

- `prediction.service.ts` checks the requested innings and over, prevents predictions for an over that has already started, maps run buckets, scores predictions after an over has completed, and aggregates points for the leaderboard. Exact bucket matches are worth 10 points, adjacent buckets 3, and other guesses 0.
- `match_features.service.ts` maps the public bucket strings (`0-5`, `6-10`, `11+`) to Prisma enum values and back.
- `match_features.controller.ts` contains the HTTP handlers for creating predictions, fetching leaderboard data, sending chat, and asking a match question. Chat is validated, rate-limited per user/match, moderated, persisted, and broadcast. The Ask endpoint retrieves match and ball information and passes derived context to the AI service.
- `ai/ai.service.ts` calls an OpenAI-compatible chat-completions endpoint when `OPENAI_API_KEY` is configured. Commentary has deterministic fallback text; unsupported Ask answers receive a fixed refusal. Chat moderation includes a small local word check and an optional AI check.

### Database setup files

- `apps/api/prisma/schema.prisma` defines the models, relationships, and enums used by Prisma.
- `apps/api/prisma/seed.ts` uses upserts to create match `demo` and its first innings (India batting). Re-running the seed does not reset existing score state.
- `apps/api/prisma/migrations/20261221134016_init/migration.sql` creates the original match, innings, ball, user, prediction, chat, and enum schema with its foreign keys and indexes.
- `apps/api/prisma/migrations/20261222100741_add_refresh_token/migration.sql` adds the refresh-token table and its constraints.
- `apps/api/prisma/migrations/migration_lock.toml` records PostgreSQL as the migration provider.
- `apps/api/package.json` defines API development, build, database generation, migration, seed, and Prisma Studio commands.

### Data model in plain English

- **User**: account name, unique email, password hash, and `FAN` or `ADMIN` role.
- **RefreshToken**: hashed token tied to a user, with expiry and optional revocation time.
- **Match**: teams and match status. The seeded match has the fixed ID `demo`.
- **Innings**: inning number, batting team, totals, legal-ball count, and completion flag. The schema allows multiple innings, but the seed creates only the first.
- **Ball**: each delivery, with match-wide sequence, innings, over/delivery indexes, runs, extras, wicket information, and optional commentary.
- **Prediction**: a user's bucket guess for one innings and over, plus its score and lifecycle state.
- **ChatMessage**: submitted message, author, match, and creation time.

Unique constraints protect user email, match/innings number, match/ball sequence, and one prediction per user/innings/over.

## 5. Frontend tour

The web app is a small Next.js app with one main client-side screen.

- `apps/web/src/app/layout.tsx` sets global fonts, page metadata, and the HTML/body shell.
- `apps/web/src/app/page.tsx` implements the match-centre screen and its client state. It loads matches, ball history, and leaderboard data; opens a WebSocket; deduplicates incoming ball events using the last sequence; updates the scoreboard and feed; and exposes the login/signup, prediction, chat, Ask AI, leaderboard, and admin controls.
- `apps/web/src/app/globals.css` imports Tailwind and defines the visual design, panels, feed, forms, responsive layout, and mobile breakpoint.
- `apps/web/next.config.ts` configures the CSS loader for Tailwind's Turbopack integration.
- `apps/web/tsconfig.json` enables strict TypeScript and Next.js types.
- `apps/web/next-env.d.ts` supplies Next.js-generated TypeScript references.
- `apps/web/eslint.config.mjs` configures ESLint for the app.
- `apps/web/package.json` defines Next dev/build/start and lint commands.
- `apps/web/README.md` contains the short web-app start note and frontend URL defaults.
- `apps/web/public/` contains static SVG assets, and `apps/web/src/app/favicon.ico` supplies the browser tab icon. The web app also has its own pnpm lock/workspace metadata.

The frontend stores the access token and user summary in browser `localStorage`, then attaches the access token as a Bearer token to protected API calls. Incoming ball, commentary, and chat messages update the displayed state. The browser reconnects the WebSocket after a close and supplies its last processed sequence.

The current page does not load historical chat messages, and the live-ball handler updates the score, wickets, and overs locally but does not recalculate the displayed run rate. The access-token expiry is currently fixed at 15 minutes in `token.service.ts`; although `JWT_EXPIRES_IN` is validated as an environment variable, that value is not used to set the token expiry.

## 6. Important end-to-end flows

### A simulated ball

1. `index.ts` starts `simulator.service.ts` after the API begins listening.
2. The simulator reads the newest active innings for `demo` and creates a delivery.
3. `delivery.service.ts` locks the match row, calculates the result with `scoring.engine.ts`, and commits both the Ball row and updated Innings row in a transaction.
4. The simulator broadcasts the persisted ball to subscribed clients.
5. Prediction scoring is requested asynchronously.
6. AI commentary is requested asynchronously; when ready, it is saved to the ball and sent as a commentary WebSocket event.
7. Once the innings reaches 120 legal balls, the simulator stops. It does not generate a 21st over.

### A browser joining or reconnecting

1. The page fetches match details and ball history over HTTP.
2. It opens `/ws` with `matchId=demo` and the last sequence it processed.
3. The server subscribes the client before fetching missed persisted balls and buffers live updates during catch-up.
4. The client receives missed balls in ascending sequence order, then any non-duplicate buffered events.
5. The browser ignores ball events with a sequence at or below its last processed value.

### Signup and protected actions

1. The browser submits credentials to `/api/auth/signup` or `/api/auth/login`.
2. The controller validates the body; the service stores a password hash and creates the refresh-token record.
3. The API returns an access JWT and user summary, and places the refresh token in an HTTP-only cookie.
4. Protected requests include the JWT in `Authorization: Bearer ...`.
5. `authenticate` verifies the JWT; admin simulation additionally checks the role via `authorize`.

### Prediction and leaderboard

1. A signed-in fan submits innings number, over number, and one of three run buckets.
2. The API verifies the match, input, and that the target over is still open; the database uniqueness constraint prevents a duplicate guess.
3. As deliveries make a full over complete, prediction evaluation sums the over's recorded runs and scores eligible predictions.
4. The leaderboard aggregates persisted points by user and sorts by points, then name.

## 7. HTTP and WebSocket interface

| Method | Path | Purpose | Access |
|---|---|---|---|
| GET | `/api/health` | API health response | Public |
| POST | `/api/auth/signup` | Create fan account | Public |
| POST | `/api/auth/login` | Sign in | Public |
| POST | `/api/auth/refresh` | Rotate refresh token | Refresh cookie |
| POST | `/api/auth/logout` | Revoke refresh token | Refresh cookie if present |
| GET | `/api/matches` | List matches and innings score | Public |
| GET | `/api/matches/:id/balls?since=<seq>` | Read balls after a sequence cursor | Public |
| POST | `/api/matches/:id/predictions` | Submit a run-bucket prediction | Authenticated |
| GET | `/api/matches/:id/leaderboard` | Read scored prediction standings | Public |
| POST | `/api/matches/:id/chat` | Send a moderated chat message | Authenticated |
| POST | `/api/matches/:id/ask` | Ask a question about database-derived match context | Authenticated |
| POST | `/api/matches/:id/simulate` | Start or stop the simulator (`{"action":"start"}` / `{"action":"stop"}`) | Admin |
| WebSocket | `/ws?matchId=<id>&since=<seq>` | Receive catch-up and live events | Public |

WebSocket event types used by the backend are `ball`, `commentary`, and `chat`.

## 8. Things to describe accurately in a submission

The project documentation describes both implemented features and the intended product. When presenting, distinguish current behavior from future work:

- The simulator covers one seeded demo match and one seeded innings. It stops after 20 legal overs but does not itself mark the innings or match as completed.
- There is no second-innings setup or official cricket-data provider integration in the current demo flow.
- The frontend is concentrated in `page.tsx`; the broader component and feature folders in the architecture document are aspirational, not present as implemented folders.
- The frontend does not currently request old chat messages or refresh the leaderboard after every live event, and its displayed run rate is not recalculated by the live-ball handler.
- Chat rate limiting uses in-memory process state. It is not shared across API instances and resets when the process restarts.
- When no LLM key is configured, commentary uses deterministic fallback text and Ask the Match returns a refusal. Moderation also has a local word check; when the AI is unavailable, the current service falls back to allowing messages that pass that check.
- The current web UI does not wire a refresh-token request into its API helper; refresh/logout service endpoints exist on the backend, but the page's logout action clears browser state.
- The PRD and task tracker include further verification and planned items. Do not claim a behavior has been tested just because it appears in those documents.
- No automated test files were found in the API or web app during this walkthrough. The API build was checked separately for the 20-over simulator change; that is not a full end-to-end test.

## 9. Suggested live demo sequence

1. Start PostgreSQL, API, and web app; show that the landing screen loads the India–Pakistan demo match.
2. Point out the score, over notation, run rate, and ball-by-ball feed.
3. Keep the page open and show a new simulated delivery appearing without a refresh.
4. Sign up or sign in, submit a prediction for the current over, and show the response in the UI.
5. Open Chat and send a message; if an AI provider is configured, demonstrate moderation. Without a provider, explain the local fallback.
6. Open Ask AI and ask for a fact supported by the displayed match data; optionally ask an unsupported question to show the refusal behavior.
7. If an admin account is available, show the Start/Stop controls and explain that server-side role authorization protects the endpoint.
8. Explain reconnect recovery using the `since` sequence cursor, then finish with the simulator's 20-legal-over stopping rule.

Do not show database credentials, JWT secrets, API keys, or `.env` values in a recording.

## 10. Submission-ready spoken walkthrough

> Hi, this is Krikbuzz Live, a real-time cricket match centre built as a pnpm monorepo. It has a Next.js frontend, an Express and TypeScript API, PostgreSQL persistence through Prisma, and WebSockets for live updates.
>
> The demo is the India versus Pakistan match with ID `demo`. The API seeds the match and its first innings, then starts a simulator when the server is ready. About every three seconds, the simulator creates a delivery. The scoring engine treats wides and no-balls as illegal deliveries, calculates runs and wickets, and formats overs from legal balls. The delivery service saves the ball and updates the innings together in a database transaction, before the event is broadcast.
>
> The browser loads the current match, ball history, and leaderboard through the REST API. It then connects to the WebSocket using the last ball sequence it received. If it reconnects, the server sends persisted missed balls in order and avoids duplicates. Commentary is generated separately after the ball is already saved and broadcast, so the AI call is not in the live scoring path.
>
> Signed-in fans can submit an over prediction, participate in match chat, and ask questions using match data. Predictions are scored after an over completes and contribute to the leaderboard. Authentication uses a JWT access token, bcrypt password hashes, and a refresh token held in an HTTP-only cookie. Simulator controls require the admin role on the backend.
>
> This is a demo implementation, not a full cricket-data platform. It focuses on one seeded match and one innings. The simulator stops after 20 legal overs, and some production features—like distributed WebSocket messaging and cross-instance chat rate limiting—remain future work. That’s the walkthrough of Krikbuzz Live.

## 11. Short glossary

- **Legal ball**: a delivery that counts toward the six balls in an over. Wides and no-balls do not count.
- **Over notation**: cricket notation such as `3.2`, meaning three complete overs plus two legal balls—not 3.2 decimal overs.
- **Sequence (`seq`)**: a match-wide increasing delivery cursor used for ordering and reconnect recovery.
- **REST API**: request/response HTTP endpoints used for loading data and submitting actions.
- **WebSocket**: a long-lived connection used to push balls, commentary, and chat events to connected browsers.
- **Prisma**: the TypeScript ORM used to read and write PostgreSQL data and manage schema migrations.
- **LLM**: a language model called for optional commentary, chat moderation, and match-question responses.
