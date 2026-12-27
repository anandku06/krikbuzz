# **ARCHITECTURE.md**

# **Krikbuzz Live — System Architecture**

**Version:** 1.0\
**Architecture Style:** Modular Monolith + Event-Driven Processing\
**Backend:** Node.js, TypeScript, Express\
**Database:** PostgreSQL + Prisma\
**Realtime:** WebSocket (`ws`)\
**Cache / Messaging:** Redis (planned)\
**Frontend:** Next.js + TypeScript

## **1. Architecture Overview**

Krikbuzz Live follows a **modular monolith architecture** with event-driven communication for real-time match updates and asynchronous AI processing.

The application is maintained as a single backend deployment, divided into independent business modules.

This approach provides:

- Clear separation of responsibilities.
- Simpler development and deployment.
- Easier debugging and testing.
- Consistent database transactions.
- A straightforward path to future scaling.

Microservices are intentionally avoided for the initial implementation because the project scope and delivery timeline do not justify their operational complexity.

## **2. High-Level System Architecture**

```mermaid
flowchart TB
    Client["Next.js Web Client"]

    subgraph Backend["Node.js + TypeScript Backend"]
        API["Express REST API"]
        Auth["Authentication & Authorization"]
        Match["Match Module"]
        Scoring["Scoring Engine"]
        Simulator["Ball Simulator"]
        WS["WebSocket Hub"]
        Prediction["Prediction Module"]
        Chat["Chat Module"]
        AI["AI Integration"]
        Jobs["Background Jobs"]
    end

    DB[("PostgreSQL")]
    Redis[("Redis - Planned")]
    LLM["External LLM Provider"]

    Client -->|"HTTP Requests"| API
    Client <-->|"WebSocket Events"| WS

    API --> Auth
    API --> Match
    API --> Prediction
    API --> Chat
    API --> AI

    Simulator --> Scoring
    Scoring --> DB
    Scoring --> WS

    Match --> DB
    Prediction --> DB
    Chat --> DB

    Scoring --> Jobs
    Jobs --> AI
    AI --> LLM
    AI --> DB
    AI --> WS

    WS -.-> Redis
    API -.-> Redis
```

## **3. Technology Stack**

| Layer             | Technology                     | Responsibility                      |
| ----------------- | ------------------------------ | ----------------------------------- |
| Frontend          | Next.js, TypeScript            | User interface                      |
| Styling           | Tailwind CSS                   | Responsive styling                  |
| Backend           | Node.js, Express, TypeScript   | REST API and business logic         |
| Database          | PostgreSQL                     | Persistent application data         |
| ORM               | Prisma                         | Database access and migrations      |
| Realtime          | `ws`                           | Live match event delivery           |
| Authentication    | JWT, bcrypt                    | Authentication and password hashing |
| Cache / Messaging | Redis                          | Planned rate limiting and Pub/Sub   |
| AI                | Gemini / Groq / compatible LLM | Commentary, Q&A, moderation         |
| Package Manager   | pnpm                           | Monorepo dependency management      |

## **4. Repository Structure**

The project uses a pnpm monorepo.

```plaintext
krikbuzz/
│
├── apps/
│   ├── api/
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── seed.ts
│   │   │
│   │   ├── src/
│   │   │   ├── config/
│   │   │   ├── middleware/
│   │   │   ├── modules/
│   │   │   │   ├── auth/
│   │   │   │   ├── matches/
│   │   │   │   ├── predictions/
│   │   │   │   ├── leaderboard/
│   │   │   │   ├── chat/
│   │   │   │   └── ai/
│   │   │   │
│   │   │   ├── websocket/
│   │   │   ├── jobs/
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   │
│   │   └── package.json
│   │
│   └── web/
│       ├── src/
│       │   ├── app/
│       │   ├── components/
│       │   ├── features/
│       │   ├── hooks/
│       │   ├── lib/
│       │   └── styles/
│       │
│       └── package.json
│
├── packages/
│   └── shared/
│
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

The exact folder structure may evolve as implementation progresses, but business modules should remain separated by responsibility.

## **5. Backend Module Responsibilities**

### **5.1 Authentication Module**

Responsibilities:

- User registration.
- User login.
- Password hashing and verification.
- Access token generation and validation.
- Refresh token lifecycle.
- Role-based authorization.

Authentication middleware validates the access token and attaches authenticated user information to the request context.

The application supports:

- `FAN`
- `ADMIN`

The backend is the source of truth for permissions.

### **5.2 Match Module**

Responsibilities:

- Retrieve available matches.
- Retrieve match details.
- Retrieve ball history.
- Retrieve current innings and scoreboard information.
- Manage demo match initialization.

The match module reads persisted match and innings information from PostgreSQL.

### **5.3 Scoring Engine**

The scoring engine is the authoritative component responsible for calculating match state.

Responsibilities:

- Calculate total delivery runs.
- Determine whether a delivery is legal.
- Update legal-ball count.
- Update wicket count.
- Calculate overs.
- Calculate run rate.
- Produce the updated innings state.

The frontend must never be responsible for authoritative score calculation.

### **5.4 Simulator Module**

Responsibilities:

- Generate demo deliveries.
- Run continuously.
- Generate at least one delivery every three seconds.
- Submit generated deliveries to the scoring and persistence flow.
- Continue from persisted match state after restarts.

The simulator must not directly broadcast unpersisted delivery data.

### **5.5 Prediction Module**

Responsibilities:

- Accept predictions.
- Validate prediction buckets.
- Enforce one prediction per user per innings and over.
- Enforce prediction locking.
- Evaluate predictions after over completion.
- Persist awarded points.

### **5.6 Leaderboard Module**

Responsibilities:

- Aggregate prediction points.
- Rank users.
- Return match-specific leaderboard information.

Leaderboard values must be derived from persisted prediction results.

### **5.7 Chat Module**

Responsibilities:

- Accept authenticated user messages.
- Validate message content.
- Enforce rate limits.
- Integrate AI moderation.
- Persist accepted messages.
- Broadcast accepted messages to connected fans.

### **5.8 AI Module**

Responsibilities:

- Generate delivery commentary.
- Answer match-related questions.
- Moderate chat messages.

AI processing should remain isolated from the core scoring and delivery pipeline.

## **6. Database Architecture**

PostgreSQL is the primary persistent data store.

Prisma is used for schema management, migrations, and database queries.

### **6.1 Entity Relationship Diagram**

```mermaid
erDiagram
    USER ||--o{ REFRESH_TOKEN : owns
    USER ||--o{ PREDICTION : submits
    USER ||--o{ CHAT_MESSAGE : writes

    MATCH ||--o{ INNINGS : contains
    MATCH ||--o{ BALL : records
    MATCH ||--o{ PREDICTION : receives
    MATCH ||--o{ CHAT_MESSAGE : contains

    INNINGS ||--o{ BALL : contains
    INNINGS ||--o{ PREDICTION : receives

    USER {
        string id PK
        string name
        string email UK
        string passwordHash
        enum role
    }

    REFRESH_TOKEN {
        string id PK
        string userId FK
        string tokenHash UK
        datetime expiresAt
        datetime revokedAt
    }

    MATCH {
        string id PK
        string team1
        string team2
        enum status
    }

    INNINGS {
        string id PK
        string matchId FK
        int inningsNumber
        string battingTeam
        int totalRuns
        int wickets
        int legalBalls
        boolean isCompleted
    }

    BALL {
        string id PK
        string matchId FK
        string inningsId FK
        int seq
        int overNumber
        int deliveryNumber
        int batterRuns
        int extraRuns
        int totalRuns
        boolean isLegal
        boolean isWicket
    }

    PREDICTION {
        string id PK
        string userId FK
        string matchId FK
        string inningsId FK
        int overNumber
        string bucket
        int points
    }

    CHAT_MESSAGE {
        string id PK
        string userId FK
        string matchId FK
        string text
        datetime createdAt
    }
```

### **6.2 Database Constraints**

Important constraints:

| Entity       | Constraint                               | Purpose                                  |
| ------------ | ---------------------------------------- | ---------------------------------------- |
| User         | Unique email                             | Prevent duplicate accounts               |
| RefreshToken | Unique token hash                        | Prevent duplicate token records          |
| Ball         | Unique `(matchId, seq)`                  | Prevent duplicate match sequence numbers |
| Prediction   | Unique `(userId, inningsId, overNumber)` | One prediction per user per over         |
| Innings      | Unique `(matchId, inningsNumber)`        | Prevent duplicate innings                |

### **6.3 Ball Data Model**

Each delivery is persisted independently.

Important fields:

| Field            | Responsibility                                   |
| ---------------- | ------------------------------------------------ |
| `matchId`        | Identifies the match                             |
| `inningsId`      | Identifies the innings                           |
| `seq`            | Match-wide event sequence                        |
| `overNumber`     | Cricket over number                              |
| `deliveryNumber` | Delivery index within the over                   |
| `batterRuns`     | Runs scored by the batter                        |
| `extraRuns`      | Runs from extras                                 |
| `totalRuns`      | Total runs from the delivery                     |
| `extrasType`     | Type of extras                                   |
| `isLegal`        | Whether the delivery increments legal-ball count |
| `isWicket`       | Whether a wicket event occurred                  |
| `wicketType`     | Type of dismissal                                |

**Important distinction:**

- `seq` is a match-wide increasing sequence number.
- `overNumber` represents the cricket over.
- `deliveryNumber` represents the delivery position.
- `isLegal` determines whether the legal-ball count increments.

Wide and no-ball deliveries increase runs but do not increment legal-ball count.

## **7. Core Delivery Processing Architecture**

The delivery processing pipeline is the central workflow of Krikbuzz Live.

### **7.1 Delivery Lifecycle**

```mermaid
flowchart TD
    A["Ball Simulator"] --> B["Generate Delivery"]
    B --> C["Delivery Service"]
    C --> D["Load Current Innings"]
    D --> E["Scoring Engine"]
    E --> F["Calculate Updated Score"]
    F --> G["Database Transaction"]
    G --> H["Persist Ball"]
    H --> I["Update Innings"]
    I --> J["Transaction Commit"]
    J --> K["WebSocket Broadcast"]
    J --> L["Trigger AI Commentary Job"]
    L --> M["Generate Commentary"]
    M --> N["Persist Commentary"]
    N --> O["Broadcast Commentary Update"]
```

### **7.2 Processing Rules**

1. The simulator generates a delivery.
2. The delivery service loads the current innings.
3. The scoring engine calculates the delivery outcome.
4. The delivery and updated innings state are persisted in a database transaction.
5. The transaction commits successfully.
6. The persisted delivery is broadcast to connected clients.
7. AI commentary generation is triggered asynchronously.
8. Generated commentary is persisted and distributed separately.

### **7.3 Transactional Consistency**

Ball insertion and innings updates must happen atomically.

If either database operation fails, the transaction must roll back.

The system must never broadcast a delivery before successful persistence.

### **7.4 Sequence Generation**

Every delivery must receive a unique, increasing sequence number within its match.

The database unique constraint on `(matchId, seq)` provides a final integrity guarantee.

The initial implementation assumes a single simulator writer. Multi-writer sequence allocation and distributed simulator coordination are future hardening tasks.

## **8. WebSocket Architecture**

The WebSocket hub is responsible for distributing match events to connected clients.

### **8.1 Connection Contract**

Clients connect using:

```plaintext
/ws?matchId=demo&since=45
```

Parameters:

| Parameter | Description                                 |
| --------- | ------------------------------------------- |
| `matchId` | Match to subscribe to                       |
| `since`   | Last successfully processed sequence number |

### **8.2 Reconnection Strategy**

The system must ensure that no delivery is missed during reconnection.

A subscribe-first, buffer, catch-up, deduplicate, and flush strategy is used.

```mermaid
sequenceDiagram
    participant C as Client
    participant W as WebSocket Hub
    participant D as PostgreSQL

    C->>W: Connect(matchId, since=45)
    W->>W: Subscribe and buffer live events
    W->>D: Fetch balls where seq > 45
    D-->>W: Ordered missed deliveries
    W-->>C: Send missed balls
    W->>W: Deduplicate buffered events
    W-->>C: Flush buffered live events
    W-->>C: Continue live streaming
```

### **8.3 Event Ordering**

The server must:

- Send missed deliveries in ascending sequence order.
- Avoid sending duplicate sequence numbers.
- Preserve the order between catch-up deliveries and buffered live events.
- Continue sending live events after catch-up is complete.

The client should also maintain its last processed sequence number.

Conceptual client-side logic:

```typescript
if (ball.seq <= lastSeq) {
  return;
}

lastSeq = ball.seq;
processBall(ball);
```

### **8.4 Match Isolation**

Each WebSocket connection subscribes to a specific match.

Events from one match must not be delivered to clients subscribed to another match.

## **9. Prediction Architecture**

Predictions are associated with a specific innings and over.

### **9.1 Prediction Lifecycle**

```mermaid
stateDiagram-v2
    [*] --> Open
    Open --> Locked: Over starts
    Locked --> Evaluated: Over completes
    Evaluated --> [*]
```

### **9.2 Prediction Flow**

1. A fan selects a prediction bucket.
2. The backend validates the authenticated user and match.
3. The backend checks whether the over has started.
4. The backend checks for an existing prediction.
5. A valid prediction is persisted.
6. When the over completes, actual runs are calculated.
7. Prediction points are awarded.
8. Leaderboard information is updated.

### **9.3 Scoring**

| Result           | Points |
| ---------------- | ------ |
| Exact bucket     | 10     |
| Adjacent bucket  | 3      |
| Incorrect bucket | 0      |

An incomplete final over must not be evaluated as a completed over.

## **10. Chat Architecture**

Chat follows a moderation-before-persistence workflow.

```
flowchart TD
    A["POST Chat Message"] --> B["Authentication"]
    B --> C["Input Validation"]
    C --> D["Rate Limit Check"]
    D --> E["AI Moderation"]
    E --> F{"Message Allowed?"}
    F -->|No| G["Return HTTP 422"]
    F -->|Yes| H["Persist Message"]
    H --> I["Broadcast to Match Clients"]
```

### **10.1 Rate Limiting**

The required limit is:

- Five messages.
- Per ten seconds.
- Per user.

Redis is planned for distributed rate limiting.

### **10.2 Moderation**

AI moderation must evaluate the message before it is persisted or broadcast.

Abusive messages must be rejected with HTTP `422`.

The moderation integration must define timeout and provider-failure behavior explicitly.

## **11. AI Architecture**

AI is isolated from the critical live scoring path.

### **11.1 AI Commentary**

```mermaid
flowchart TD
    A["Persisted Ball"] --> B["Trigger Background Job"]
    A --> C["Immediate WebSocket Broadcast"]
    B --> D["LLM Provider"]
    D --> E["Generate One-line Commentary"]
    E --> F["Persist Commentary"]
    F --> G["Broadcast Commentary Update"]
```

Design principles:

- Commentary generation is asynchronous.
- Commentary uses delivery data only.
- LLM latency must not delay score delivery.
- AI failures must not stop the simulator.
- Commentary should be associated with its corresponding ball.

### **11.2 Ask the Match**

```mermaid
flowchart TD
    A["User Question"] --> B["Question Analysis"]
    B --> C["Retrieve Match Statistics"]
    C --> D["Build Grounded Context"]
    D --> E["LLM"]
    E --> F{"Can Context Answer?"}
    F -->|Yes| G["Generate Answer"]
    F -->|No| H["Return Refusal"]
```

The LLM must not be treated as the source of match statistics.

The database is the source of truth. The LLM is responsible only for generating a natural-language response from retrieved information.

### **11.3 AI Moderation**

AI moderation is integrated into the chat submission pipeline.

It must execute before message persistence and broadcasting.

## **12. Redis Architecture — Planned**

Redis is not required for the initial single-instance implementation but is reserved for future scaling.

Potential responsibilities:

| Capability       | Purpose                                       |
| ---------------- | --------------------------------------------- |
| Rate limiting    | Distributed chat rate limits                  |
| Pub/Sub          | WebSocket event distribution across instances |
| Job coordination | Background job coordination                   |
| Caching          | Frequently requested match information        |

### **Multi-Instance WebSocket Design**

When multiple API instances are introduced:

1. A delivery is persisted by the processing instance.
2. The instance publishes the event to Redis.
3. All WebSocket instances subscribe to the relevant event channel.
4. Each instance broadcasts to its locally connected clients.

Redis Pub/Sub is a distribution mechanism, not the source of truth. PostgreSQL remains authoritative for persisted deliveries and reconnect recovery.

## **13. Security Architecture**

Security is enforced at the backend boundary.

### **Authentication**

- Passwords are hashed before storage.
- Access tokens are validated on protected requests.
- Refresh tokens are stored as hashes.
- Refresh token rotation is supported.
- Logout revokes the active refresh token.

### **Authorization**

- Fan and admin roles are stored server-side.
- Admin routes require explicit role validation.
- Frontend visibility is not considered authorization.

### **Input Validation**

- Request bodies are validated before business logic execution.
- Query parameters are validated.
- Prediction buckets are restricted to supported values.
- Chat content is validated before moderation.
- Invalid input must return appropriate HTTP errors.

## **14. Error Handling and Reliability**

The backend should follow consistent error-handling practices.

| Scenario               | Expected behavior            |
| ---------------------- | ---------------------------- |
| Invalid authentication | Reject request               |
| Unauthorized role      | HTTP 403                     |
| Unknown match          | HTTP 404                     |
| Invalid input          | HTTP 400 or validation error |
| Duplicate prediction   | Reject request               |
| Chat abuse             | HTTP 422                     |
| Database failure       | Roll back transaction        |
| AI provider failure    | Do not interrupt live match  |
| WebSocket disconnect   | Allow reconnect and catch-up |

Core match functionality must remain independent of AI provider availability.

## **15. Deployment Architecture**

The initial deployment consists of:

- One frontend application.
- One persistent backend process.
- One PostgreSQL database.
- An external LLM provider.

The backend must run as a persistent process because the demo simulator is expected to operate continuously.

The simulator must resume from persisted match state after a backend restart.

Deployment configuration must account for:

- Environment variables.
- Database connectivity.
- Database migrations.
- Persistent backend execution.
- WebSocket support.
- LLM API credentials.
- CORS and frontend origin configuration.

## **16. Architecture Decisions and Trade-offs**

| Decision                   | Reason                                                       |
| -------------------------- | ------------------------------------------------------------ |
| Modular monolith           | Reduces deployment and operational complexity                |
| PostgreSQL                 | Provides relational consistency and transactional support    |
| Prisma                     | Type-safe database access and migrations                     |
| Central scoring engine     | Keeps score calculations consistent                          |
| Persist before broadcast   | Prevents clients receiving uncommitted deliveries            |
| Match-wide sequence number | Enables reliable event ordering and recovery                 |
| Native `ws`                | Aligns with the required `/ws` WebSocket contract            |
| Asynchronous AI commentary | Keeps AI latency outside the live scoring path               |
| Database-grounded Q&A      | Prevents fabricated match statistics                         |
| Redis planned for later    | Avoids unnecessary infrastructure during initial development |

## **17. Future Architecture Improvements**

After mandatory functionality is stable, the architecture can be extended with:

- Redis Pub/Sub for multiple WebSocket instances.
- Distributed simulator locking.
- Robust sequence allocation for multiple writers.
- Background job queue for AI processing.
- Retry and dead-letter handling for failed AI jobs.
- Observability through structured logs and metrics.
- Automated integration and load testing.
- AI-generated innings summaries.
