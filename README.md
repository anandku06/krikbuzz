# Krikbuzz Live

Krikbuzz Live is a real-time cricket match centre for the always-live `demo` match. It provides a persistent scoreboard, ball-by-ball delivery history, WebSocket updates, fan predictions, a leaderboard, moderated fan chat, AI commentary, and grounded match questions.

## Features

- Live demo match between India and Pakistan
- Persistent, transactionally updated match and innings scores
- Ball sequencing and reconnect catch-up over WebSocket
- JWT authentication with refresh-token rotation
- Over predictions and persistent leaderboard points
- Match-specific fan chat with moderation and rate limiting
- Asynchronous AI commentary for every delivery
- Database-grounded Ask the Match answers
- Admin-only simulator controls
- Responsive Next.js match centre

## Architecture

The project is a pnpm monorepo using a modular monolith backend.

```text
krikbuzz/
├── apps/
│   ├── api/       Express, TypeScript, Prisma, PostgreSQL, WebSockets
│   └── web/       Next.js, React, TypeScript
├── docs/          Product, architecture, rules, and task specifications
├── infra/         Local PostgreSQL container configuration
└── packages/shared/
```

PostgreSQL is the source of truth. A delivery is committed before it is broadcast. Match-wide `seq` values provide ordered event recovery.

Detailed documentation:

- [Architecture](./docs/ARCHITECTURE.md)
- [Product requirements](./docs/PRD.md)
- [Engineering rules](./docs/RULES.md)
- [Task tracker](./docs/TASKS.md)

## Prerequisites

- Node.js 20 or newer
- pnpm 10
- Docker Desktop or Docker Engine

## Installation

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
docker compose -f infra/docker-compose.yml up -d
```

The PostgreSQL service is available at `localhost:5432` with:

```text
Database: krikbuzz
User:     krikbuzz
Password: krikbuzz_dev
```

## Database Setup

From the repository root:

```bash
pnpm --filter @krikbuzz/api db:migrate
pnpm --filter @krikbuzz/api db:seed
```

The seed creates match `demo`, India versus Pakistan, and innings 1.

Useful database commands:

```bash
pnpm --filter @krikbuzz/api db:generate
pnpm --filter @krikbuzz/api db:studio
```

## Running Locally

Start the backend:

```bash
pnpm dev:api
```

Start the frontend in a separate terminal:

```bash
pnpm dev:web
```

Open:

- Web: `http://localhost:3000`
- API: `http://localhost:4000`
- Health: `http://localhost:4000/api/health`
- WebSocket: `ws://localhost:4000/ws?matchId=demo&since=0`

The backend starts the demo simulator automatically and generates deliveries approximately every three seconds.

## Environment Variables

API variables:

| Variable | Purpose |
| --- | --- |
| `PORT` | Backend HTTP/WebSocket port |
| `DATABASE_URL` | PostgreSQL connection string for the app (Neon pooled URL is suitable) |
| `DIRECT_URL` | Direct PostgreSQL connection string used by Prisma migrations |
| `JWT_SECRET` | Access-token signing secret |
| `JWT_EXPIRES_IN` | JWT expiration configuration |
| `NODE_ENV` | `development`, `test`, or `production` |
| `CLIENT_URL` | Allowed frontend origin |
| `OPENAI_API_KEY` | Optional compatible LLM provider API key |
| `OPENAI_BASE_URL` | Optional OpenAI-compatible API base URL |
| `OPENAI_MODEL` | Commentary, moderation, and Q&A model |

Frontend variables:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Express API base URL |
| `NEXT_PUBLIC_WS_URL` | WebSocket base URL |

The application uses deterministic fallback commentary and refuses unsupported match questions when no LLM provider is configured.

## API Overview

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `POST` | `/api/auth/signup` | Create a fan account |
| `POST` | `/api/auth/login` | Authenticate |
| `POST` | `/api/auth/refresh` | Rotate refresh token |
| `POST` | `/api/auth/logout` | Revoke refresh token |
| `GET` | `/api/matches` | List matches and scores |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Fetch deliveries after a sequence |
| `POST` | `/api/matches/:id/predictions` | Submit an over prediction |
| `GET` | `/api/matches/:id/leaderboard` | Fetch ranked predictions |
| `POST` | `/api/matches/:id/chat` | Submit a chat message |
| `POST` | `/api/matches/:id/ask` | Ask a grounded match question |
| `POST` | `/api/matches/:id/simulate` | Start or stop the simulator as admin |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Subscribe to live match events |

Protected requests use:

```http
Authorization: Bearer <access-token>
```

## Build and Verification

Build both applications:

```bash
pnpm build
```

Build individually:

```bash
pnpm --filter @krikbuzz/api build
pnpm --filter @krikbuzz/web build
```

Run the API health check:

```bash
curl http://localhost:4000/api/health
```

## Production Notes

- Set a strong, unique `JWT_SECRET`.
- Configure `CLIENT_URL` and CORS for the deployed frontend origin.
- Configure PostgreSQL through `DATABASE_URL`; for Neon, use its pooled URL here and its direct (non-pooled) URL as `DIRECT_URL`.
- Run migrations before starting the application.
- Use HTTPS and secure cookies in production.
- Persist the backend process because the demo simulator runs inside it.
- Redis is planned for distributed rate limiting and multi-instance WebSocket Pub/Sub.

## Stopping Local Services

```bash
docker compose -f infra/docker-compose.yml down
```

To remove the persisted PostgreSQL volume:

```bash
docker compose -f infra/docker-compose.yml down -v
```
