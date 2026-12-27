# **RULES.md**

# **Krikbuzz Live — Engineering Rules & Project Invariants**

This document defines the rules that every module must follow to maintain correctness, consistency, security, and reliability across Krikbuzz Live.

These rules take priority over implementation convenience. If a feature conflicts with an invariant, preserve the invariant and redesign the implementation.

## **1. Architecture Rules**

1. Follow a **modular monolith** architecture.
2. Keep modules separated by business responsibility:
   - Auth
   - Matches
   - Balls
   - Predictions
   - Leaderboard
   - Chat
   - AI
   - WebSocket
   - Simulator
3. Controllers should handle HTTP concerns only.
4. Business logic belongs in services.
5. Database access should remain inside the relevant service or repository layer.
6. Shared utilities must not contain feature-specific business logic.
7. Avoid circular dependencies between modules.
8. Do not introduce microservices, Kafka, Kubernetes, or unnecessary infrastructure for this assignment.
9. Keep the backend independent of frontend implementation details.
10. All important business rules must be enforced by the backend.

## **2. Database Rules**

1. PostgreSQL is the source of truth for persistent application data.
2. Use Prisma for database access.
3. Every database model must have an appropriate primary key.
4. Add unique constraints for business rules that must never be violated.
5. Add indexes for frequently queried fields.
6. Use database transactions whenever multiple writes must succeed or fail together.
7. Never rely exclusively on frontend validation for data integrity.
8. Store timestamps consistently.
9. Do not store passwords or raw refresh tokens in plaintext.
10. Use migrations to evolve the database schema. Do not make undocumented production schema changes.

### **Important constraints**

| Entity       | Rule                                               |
| ------------ | -------------------------------------------------- |
| User         | Email must be unique.                              |
| Ball         | `(matchId, seq)` must be unique.                   |
| Prediction   | One prediction per user, match, innings, and over. |
| RefreshToken | Store only its hash.                               |
| ChatMessage  | Must reference a valid user and match.             |

## **3. Cricket Scoring Rules**

The scoring engine is the single source of truth for match calculations.

1. Never calculate authoritative scores in the frontend.
2. Every delivery must be persisted.
3. Every delivery must receive a unique, increasing match-wide `seq`.
4. `seq` must not be confused with over number or delivery number.
5. Runs must include batter runs and applicable extras.
6. Wickets must be updated according to the dismissal rules.
7. Only legal deliveries increment the legal-ball count.
8. Wide and no-ball deliveries must not increment legal-ball count.
9. Overs must be calculated using legal deliveries only.
10. Run rate must be calculated using completed legal-ball count.

### **Score calculation**

\\[ \text{Total Runs} = \text{Batter Runs} + \text{Extras} \\]

\\[ \text{Run Rate} = \frac{\text{Total Runs}}{\text{Legal Balls}/6} \\]

If legal balls are zero, run rate must be zero.

### **Over notation**

Cricket overs must use legal-ball notation, not decimal notation.

Examples:

| Legal balls | Displayed overs |
| ----------- | --------------- |
| 1           | 0.1             |
| 5           | 0.5             |
| 6           | 1.0             |
| 9           | 1.3             |
| 12          | 2.0             |

Never display 9 legal balls as `1.5` overs.

### **Delivery invariants**

- A delivery must belong to a valid match and innings.
- A completed innings must not accept new deliveries.
- Innings totals and the persisted ball must be updated atomically.
- A failed database transaction must not produce a broadcast event.
- Sequence allocation must remain safe under concurrent writes.

The current single-simulator sequence strategy must not be assumed safe for multiple concurrent writers. Add database-level serialization, atomic allocation, or retry handling before supporting multiple simulator instances.

## **4. Simulator Rules**

1. The demo match ID must remain `demo`.
2. The simulator must generate at least one delivery every three seconds.
3. The simulator must continue looping while the demo match is active.
4. The simulator must use the scoring engine rather than modifying innings totals independently.
5. Every generated delivery must go through the delivery persistence service.
6. The simulator must never broadcast a delivery before it is committed to the database.
7. Simulator failures must be logged.
8. A simulator failure must not corrupt persisted match state.
9. Only one simulator should control a given match at a time.
10. Simulator shutdown must be graceful.

The current in-memory running flag is sufficient only for a single backend process. Multi-instance deployment requires a distributed lock or equivalent coordination mechanism.

## **5. Event and WebSocket Rules**

WebSocket events must be reliable, ordered, and recoverable.

1. Use the required endpoint:

   `/ws?matchId=<id>&since=<seq>`

2. Every ball event must include:
   - `type: "ball"`
   - `seq`
   - Match and delivery information.
3. Sequence numbers must increase monotonically for a match.
4. Events must be broadcast only after successful persistence.
5. Clients must maintain their latest successfully processed sequence number.
6. Clients must ignore duplicate or stale events.
7. A reconnecting client must receive every missed ball.
8. Missed balls must arrive in ascending sequence order.
9. Live events must not overtake historical catch-up events.
10. Disconnected clients must be removed from subscriptions.

### **Reconnection protocol**

Use the following sequence:

1. Accept and validate the connection.
2. Subscribe the client to live events.
3. Buffer incoming live events.
4. Fetch persisted events where `seq > since`.
5. Send historical events in ascending order.
6. Deduplicate buffered events against fetched events.
7. Flush remaining buffered events in sequence order.
8. Continue normal live delivery.

```mermaid
flowchart TD
    A[Client connects with last seq] --> B[Subscribe to live events]
    B --> C[Buffer incoming events]
    C --> D[Fetch missed balls from database]
    D --> E[Send missed balls in sequence order]
    E --> F[Deduplicate buffered events]
    F --> G[Flush remaining live events]
    G --> H[Continue live streaming]
```

### **Client-side deduplication**

The client must never process an event whose sequence number is less than or equal to its last processed sequence number.

```typescript
if (ball.seq <= lastSeq) {
  return;
}

lastSeq = ball.seq;
processBall(ball);
```

## **6. Authentication and Authorization Rules**

1. Passwords must be hashed using bcrypt.
2. Access tokens must be signed using a secret stored in environment variables.
3. Access tokens must have an appropriate expiry.
4. Refresh tokens must be cryptographically random.
5. Store only hashed refresh tokens in the database.
6. Refresh token rotation must revoke the previous token.
7. Logout must revoke the active refresh token.
8. Authentication middleware must verify access tokens.
9. Refresh endpoints must remain usable when the access token has expired.
10. Never expose refresh tokens in JSON responses.
11. Never trust user IDs or roles supplied by the client.
12. Derive authenticated identity from the verified token.
13. Enforce authorization on the server.
14. Only admins may access simulator control endpoints.

### **Required authentication response**

Signup and login must return:

```json
{
  "token": "<access-token>",
  "user": {
    "id": "<user-id>",
    "name": "<user-name>",
    "email": "<user-email>",
    "role": "fan"
  }
}
```

The refresh token must be delivered through the configured secure HTTP-only cookie, not the response body.

## **7. Prediction Rules**

1. Predictions are associated with a match, innings, over, and user.
2. Each fan may submit only one prediction per over.
3. Accepted buckets are:
   - `0-5`
   - `6-10`
   - `11+`
4. Predictions must be submitted before the target over begins.
5. The server must enforce prediction locking.
6. A locked prediction must not be modified.
7. Predictions must be scored only after the over is completed.
8. An incomplete final over must not be scored as a completed over.

### **Scoring**

| Result           | Points |
| ---------------- | ------ |
| Correct bucket   | 10     |
| Adjacent bucket  | 3      |
| Incorrect bucket | 0      |

The leaderboard must use persisted prediction points, not client-calculated values.

## **8. Chat and Moderation Rules**

1. Chat messages must belong to an authenticated user and valid match.
2. Chat messages must be validated before processing.
3. Enforce a limit of five messages per user per ten seconds.
4. Use Redis for distributed rate limiting when multiple backend instances are supported.
5. Run moderation before persisting or broadcasting a message.
6. Abusive messages must be rejected with HTTP 422.
7. Rejected messages must never be broadcast.
8. Persist accepted messages before broadcasting them.
9. Chat events must include enough information for clients to display the sender and timestamp.
10. Handle moderation provider timeouts and failures explicitly.

### **Chat processing flow**

```mermaid
flowchart TD
    A[Incoming chat request] --> B[Authenticate user]
    B --> C[Validate message]
    C --> D[Check rate limit]
    D --> E[Run AI moderation]
    E --> F{Message safe?}
    F -->|No| G[Return HTTP 422]
    F -->|Yes| H[Persist message]
    H --> I[Broadcast to match clients]
```

## **9. AI Integration Rules**

AI must enhance the experience without becoming a dependency for core match correctness.

### **AI commentary**

1. Generate commentary from persisted ball data only.
2. Do not invent player names, pitch conditions, or match statistics.
3. Commentary generation must be asynchronous.
4. AI latency must never block scoring or live ball broadcasting.
5. Store generated commentary where appropriate.
6. Handle provider errors and timeouts gracefully.

### **Ask the Match**

1. Retrieve match statistics from PostgreSQL before generating an answer.
2. Pass only relevant, database-derived context to the LLM.
3. Instruct the LLM not to invent statistics.
4. If the answer cannot be derived from available data, return a clear refusal.
5. Never treat an LLM response as the source of truth for match statistics.

### **AI moderation**

1. Moderation must happen before message persistence and broadcasting.
2. Use a bounded timeout.
3. Define an explicit failure policy.
4. Do not silently allow potentially abusive content when moderation fails unless that behaviour is an intentional, documented policy.

## **10. API and Validation Rules**

1. Follow the assignment's API contract exactly.
2. Use the correct HTTP methods and status codes.
3. Validate request bodies, parameters, and query strings.
4. Return consistent error responses.
5. Do not expose stack traces or internal database errors to clients.
6. Use appropriate status codes for validation, authentication, authorization, and missing resources.
7. Keep controllers thin.
8. Do not return unnecessary sensitive fields.
9. Ensure pagination and sequence filters are deterministic.
10. Keep API response formats stable.

### **Required endpoints**

| Method | Endpoint                             | Responsibility          |
| ------ | ------------------------------------ | ----------------------- |
| GET    | `/api/health`                        | Health check            |
| POST   | `/api/auth/signup`                   | Register user           |
| POST   | `/api/auth/login`                    | Authenticate user       |
| GET    | `/api/matches`                       | List matches            |
| GET    | `/api/matches/:id/balls?since=<seq>` | Fetch missed balls      |
| WS     | `/ws?matchId=<id>&since=<seq>`       | Live match updates      |
| POST   | `/api/matches/:id/predictions`       | Submit prediction       |
| GET    | `/api/matches/:id/leaderboard`       | Fetch leaderboard       |
| POST   | `/api/matches/:id/chat`              | Send chat message       |
| POST   | `/api/matches/:id/ask`               | Ask match question      |
| POST   | `/api/matches/:id/simulate`          | Admin simulator control |

### **Health response**

```json
{
  "status": "ok"
}
```

### **Ask response**

```json
{
  "answer": "The answer based on stored match data."
}
```

## **11. Code Quality Rules**

1. Use TypeScript strict mode.
2. Avoid `any`; define explicit types for domain entities and service contracts.
3. Use descriptive names for variables, functions, and files.
4. Keep functions focused on one responsibility.
5. Avoid deeply nested conditional logic.
6. Extract reusable business logic into services.
7. Use centralized error handling.
8. Avoid duplicating validation and scoring logic.
9. Keep configuration in dedicated config modules.
10. Never hardcode secrets, URLs, or environment-specific configuration.
11. Add comments for non-obvious business decisions, not obvious code.
12. Remove unused code and debug logs before submission.

### **Suggested module responsibility**

| Layer        | Responsibility                               |
| ------------ | -------------------------------------------- |
| Routes       | Define endpoints and middleware              |
| Controllers  | Parse requests and return responses          |
| Services     | Implement business logic                     |
| Repositories | Encapsulate database operations where needed |
| Schemas      | Validate external input                      |
| Types        | Define shared TypeScript contracts           |
| Middleware   | Authentication, authorization, rate limiting |
| Config       | Environment and infrastructure configuration |

## **12. Testing Rules**

1. Test business logic independently of HTTP controllers.
2. Test scoring calculations with legal and illegal deliveries.
3. Test sequence ordering and duplicate prevention.
4. Test transaction behaviour.
5. Test prediction locking and scoring.
6. Test authentication and authorization.
7. Test chat rate limiting and moderation.
8. Test WebSocket reconnect behaviour.
9. Test AI failure scenarios.
10. Test the required API response contracts.
11. Test the application using multiple concurrent clients.
12. Do not consider a feature complete until its critical paths have been verified.

### **Mandatory end-to-end scenarios**

- Two clients receive the same live ball.
- A disconnected client receives all missed balls after reconnecting.
- A fan cannot access admin simulator controls.
- A user cannot submit multiple predictions for the same over.
- A prediction cannot be submitted after the over begins.
- Abusive chat messages are rejected.
- AI commentary does not delay live scoring.
- Ask the Match refuses questions unsupported by stored data.

## **13. Git and Configuration Rules**

1. Commit related changes together.
2. Use descriptive commit messages.
3. Do not commit `.env` files or secrets.
4. Maintain an `.env.example` with placeholder values.
5. Do not commit generated build artifacts unless explicitly required.
6. Keep migrations committed.
7. Do not rewrite shared Git history without a clear reason.
8. Keep the main branch in a working state.

## **14. Scope and Delivery Rules**

1. Mandatory assignment requirements take priority over optional features.
2. Complete the live match engine before optional AI enhancements.
3. Complete realtime reliability before adding UI animations.
4. Complete predictions and chat before optional engagement features.
5. Do not introduce microservices for the current scope.
6. Do not add Kafka or Kubernetes without a demonstrated need.
7. Redis pub/sub is a later scaling enhancement, not a prerequisite for the initial single-instance implementation.
8. Keep the final development phase focused on testing and deployment.
9. Do not compromise correctness for visual polish.
10. Prefer a fully working product over many partially implemented features.

## **15. Definition of Engineering Done**

A task is considered complete only when:

- Its implementation is finished.
- Its input validation is in place.
- Its failure cases are handled.
- Its security requirements are enforced.
- Its important business rules are covered by tests.
- Its integration with dependent modules is verified.
- Its behaviour matches the required API contract, where applicable.

**Core principle:** PostgreSQL is the source of truth, the backend owns business rules, WebSocket distributes persisted events, and AI enhances the experience without controlling match correctness.
