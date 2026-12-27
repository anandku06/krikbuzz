# **Krikbuzz Live — Development Task Tracker**

> **Purpose:** Track implementation progress, pending work, verification, and submission readiness.
>
> **Status legend:**
>
> - Completed and manually verified.
> - Pending.
> - \*\*Verify\*\* Implemented or partially implemented, but final verification is still required.

## **1. Project Foundation**

### **Day 1 — Backend Foundation and Authentication**

- Initialize pnpm monorepo.
- Set up the Express + TypeScript backend.
- Configure PostgreSQL connection.
- Configure Prisma ORM and migrations.
- Create initial database schema.
- Implement environment variable validation using Zod.
- Configure Express middleware and cookie parsing.
- Implement user signup.
- Implement user login.
- Hash passwords securely using bcrypt.
- Generate access JWTs.
- Implement refresh token generation and rotation.
- Store hashed refresh tokens in the database.
- Implement refresh token expiry and revocation.
- Implement logout.
- Implement access-token authentication middleware.
- Populate authenticated user context with ID and role.
- **Verify** Signup and login against the required response contract.
- **Verify** Refresh token rotation, expiry, and reuse prevention.
- **Verify** Logout invalidates the refresh token.
- **Verify** Protected routes reject missing and invalid access tokens.
- **Verify** Fan and admin role enforcement.

**Milestone:** Backend foundation and authentication.

## **2. Live Match Engine**

### **Day 2 — Match Setup, Scoring and Simulator**

#### **Database and demo match**

- Create the demo match with ID `demo`.
- Seed India and Pakistan as participating teams.
- Seed the first innings.
- Initialize innings score, wickets, and legal-ball count.
- Create the Ball persistence model with sequence numbers.
- **Verify** Database constraints for unique `(matchId, seq)`.

#### **Scoring engine**

- Implement `calculateDelivery`.
- Calculate total delivery runs.
- Identify legal and illegal deliveries.
- Update innings runs.
- Update innings wickets.
- Update legal-ball count.
- Calculate overs using legal deliveries.
- Calculate run rate.
- Manually test boundary, wide, and wicket scenarios.
- **Verify** Scoring against additional extras and dismissal scenarios.
- Handle dismissal types that do not count as a wicket against the team.
- Validate penalty-run and other extras behaviour.
- Handle innings completion and over transitions correctly.

#### **Delivery persistence**

- Implement delivery persistence service.
- Persist ball and update innings in a single transaction.
- Assign a match-wide sequence number.
- Persist delivery metadata.
- Verify the first persisted delivery and innings score.
- **Verify** Concurrent delivery writes cannot generate duplicate sequence numbers.
- Add suitable transaction retry or serialization handling if required.

#### **Ball simulator**

- Implement simulator service.
- Generate randomized demo deliveries.
- Configure a three-second delivery interval.
- Implement simulator start/stop behaviour.
- Manually test simulator execution.
- Start the simulator automatically with the backend.
- Prevent duplicate simulator instances within the application.
- Resume sequence generation correctly after a server restart.
- Implement graceful simulator shutdown.
- Refine simulation rules for strike rotation, over transitions, wickets, and innings completion.

#### **Match APIs**

- Implement `GET /api/matches`.
- Implement `GET /api/matches/:id/balls?since=<seq>`.
- Return balls in ascending sequence order.
- Validate the `since` query parameter.
- **Verify** Route parameter mapping for `req.params.id`.
- **Verify** Both GET endpoints with Postman or an equivalent API client.
- **Verify** Missing match returns HTTP 404.
- **Verify** Ball history returns every ball with `seq > since`.

**Milestone:** A persistent demo match that continuously generates deliveries and maintains an accurate scoreboard.

## **3. Realtime Infrastructure**

### **Day 3 — WebSocket Hub**

- Create WebSocket server using the `ws` library.
- Expose the required `/ws` endpoint.
- Parse `matchId` and `since` query parameters.
- Validate match existence during connection.
- Subscribe clients to their requested match.
- Broadcast persisted ball events to connected clients.
- Include `type: "ball"` in every ball event.
- Include an increasing integer `seq` in every ball event.
- Ensure a ball is broadcast only after successful database persistence.
- Implement per-match client subscription management.
- Implement client disconnect cleanup.

#### **Reconnection and event ordering**

- Implement subscribe-first reconnection flow.
- Buffer live events while fetching missed balls.
- Fetch missed balls from PostgreSQL using `seq > since`.
- Send missed events in ascending sequence order.
- Deduplicate buffered events against database catch-up events.
- Flush buffered events after catch-up.
- Continue normal live broadcasting.
- Implement client-side sequence tracking.
- Ignore duplicate or stale events on the client.
- Test reconnecting after multiple deliveries have occurred.
- Verify no missed or out-of-order events during reconnection.
- Measure broadcast latency against the one-second requirement.

**Milestone:** Multiple clients receive the same live match updates, including missed deliveries after reconnecting.

## **4. Predictions and Leaderboard**

### **Day 4 — Prediction Engine**

#### **Prediction APIs and validation**

- Implement `POST /api/matches/:id/predictions`.
- Validate innings, over, and bucket.
- Accept only `0-5`, `6-10`, and `11+` buckets.
- Require authenticated users.
- Enforce one prediction per fan per innings and over.
- Add database uniqueness constraint for prediction ownership and over.
- Reject predictions after the target over has started.
- Validate that the requested match and innings exist.

#### **Prediction lifecycle**

- Define prediction open and locked states.
- Open predictions before the next over begins.
- Lock predictions server-side when the over starts.
- Prevent updates to locked predictions.
- Calculate actual runs after an over is completed.
- Award 10 points for the correct bucket.
- Award 3 points for an adjacent bucket.
- Award 0 points otherwise.
- Do not score incomplete overs as completed overs.
- Persist prediction points.

#### **Leaderboard**

- Implement `GET /api/matches/:id/leaderboard`.
- Aggregate prediction points per user.
- Return users in descending points order.
- Define deterministic tie-breaking.
- Update leaderboard after prediction scoring.
- Test multiple users and multiple completed overs.

**Milestone:** Fans can predict over scores and compete through a persistent leaderboard.

## **5. Fan Chat and Moderation**

### **Day 4–5 — Chat System**

#### **Chat API**

- Implement `POST /api/matches/:id/chat`.
- Validate message text.
- Require authentication.
- Persist accepted messages.
- Broadcast accepted messages to connected match clients.
- Include sender and timestamp in chat events.

#### **Rate limiting**

- Configure Redis.
- Implement a per-user sliding-window rate limiter.
- Enforce 5 messages per 10 seconds.
- Return an appropriate rate-limit response.
- Test limits across repeated requests.

#### **AI moderation**

- Integrate an LLM moderation provider.
- Run moderation before persisting a message.
- Reject abusive messages with HTTP 422.
- Do not broadcast rejected messages.
- Configure moderation request timeout.
- Define explicit behaviour when the AI provider fails.
- Add deterministic fallback checks where appropriate.
- Test safe, abusive, and borderline messages.

**Milestone:** Fans can chat in real time with rate limiting and moderation.

## **6. AI Integration**

### **Day 5 — Commentary and Ask the Match**

#### **AI commentary**

- Select and configure the LLM provider.
- Create a dedicated AI commentary service.
- Generate one line of commentary for every persisted ball.
- Build prompts using ball data only.
- Keep commentary generation asynchronous.
- Ensure AI latency never blocks ball persistence or broadcasting.
- Persist generated commentary.
- Broadcast commentary updates to connected clients.
- Handle provider timeouts and failures.
- Test commentary generation for boundaries, wickets, and dot balls.

#### **Ask the Match**

- Implement `POST /api/matches/:id/ask`.
- Validate the question.
- Retrieve relevant match statistics from PostgreSQL.
- Support questions about top scorers.
- Support questions about wickets and current score.
- Support questions about run rate.
- Support questions about boundaries.
- Support questions about previous overs.
- Construct grounded context before calling the LLM.
- Instruct the LLM to use only supplied match data.
- Refuse questions that cannot be answered from stored data.
- Return the required `{ "answer": "..." }` response.
- Test questions with available and unavailable information.

**Milestone:** Every ball receives AI commentary, and users can ask questions about the match without fabricated statistics.

## **7. Admin Functionality**

### **Day 5 — Simulator Controls**

- Implement `POST /api/matches/:id/simulate`.
- Require authenticated admin role.
- Enforce admin authorization on the backend.
- Define supported simulator actions.
- Validate simulator action payloads.
- Prevent unauthorized simulator control.
- Test with fan and admin accounts.
- Verify fan requests receive HTTP 403.

**Milestone:** Only admins can control simulator operations.

## **8. Frontend Development**

### **Day 3–5 — Match Centre UI**

#### **Foundation**

- Set up Next.js + TypeScript frontend.
- Configure Tailwind CSS.
- Establish reusable UI components.
- Implement responsive application layout.
- Integrate backend API client.
- Implement signup and login screens.
- Persist authentication appropriately.
- Handle access-token expiry and refresh.

#### **Match centre**

- Create landing page with live match card.
- Create match centre page.
- Display team names and match status.
- Display runs, wickets, overs, and run rate.
- Display current over information.
- Implement live scoreboard updates.
- Create ball-by-ball feed.
- Display AI commentary.
- Add visual treatment for boundaries and wickets.

#### **Fan experience**

- Create predictions interface.
- Display open and locked prediction states.
- Display prediction results and earned points.
- Create leaderboard interface.
- Create realtime fan chat interface.
- Display timestamps and message authors.
- Create Ask the Match conversational interface.
- Display loading and error states for AI responses.

#### **Product quality**

- Implement mobile-first navigation.
- Add loading states.
- Add empty states.
- Add error states.
- Ensure keyboard accessibility.
- Add screen-reader-friendly labels.
- Test responsive layouts on mobile and desktop.
- Verify reconnect behaviour in the UI.
- Ensure UI state remains consistent with server events.

**Milestone:** A complete, responsive cricket match centre.

## **9. Testing and Quality Assurance**

### **Day 6 — End-to-End Verification**

#### **API contract tests**

- Verify `GET /api/health` returns `{ "status": "ok" }`.
- Verify signup response contract.
- Verify login response contract.
- Verify `GET /api/matches`.
- Verify `GET /api/matches/:id/balls?since=<seq>`.
- Verify WebSocket `/ws?matchId=demo&since=<seq>`.
- Verify prediction creation.
- Verify leaderboard response.
- Verify chat API.
- Verify Ask the Match response.
- Verify admin-only simulate API.

#### **Critical scenarios**

- Open the same match in two browser sessions.
- Verify both clients receive the same ball updates.
- Disconnect one client while deliveries continue.
- Reconnect using the last received sequence number.
- Verify every missed ball arrives in order.
- Verify duplicate events are ignored.
- Submit multiple predictions for the same over.
- Verify only one prediction is accepted per user.
- Attempt a prediction after the over starts.
- Verify prediction locking.
- Verify correct and adjacent bucket scoring.
- Verify incomplete overs are not scored prematurely.
- Send more than five chat messages within ten seconds.
- Verify rate limiting.
- Send an abusive chat message.
- Verify HTTP 422 and no broadcast.
- Attempt admin simulation with a fan account.
- Verify HTTP 403.
- Ask a question that cannot be answered from stored data.
- Verify the AI refuses instead of inventing statistics.

#### **Reliability**

- Test simulator behaviour after backend restart.
- Test database connection failure handling.
- Test LLM provider timeout handling.
- Test WebSocket client disconnect cleanup.
- Check logs for unhandled errors.
- Check for duplicate or inconsistent scoreboard updates.

**Milestone:** All mandatory flows work reliably and satisfy the assignment contract.

## **10. Deployment and Submission**

### **Day 6–Submission**

- Prepare production environment variables.
- Ensure secrets are not committed to Git.
- Configure production PostgreSQL.
- Run production database migrations.
- Deploy backend.
- Deploy frontend.
- Configure frontend API base URL.
- Configure WebSocket URL.
- Verify backend remains continuously running.
- Verify simulator continues generating deliveries.
- Verify demo match survives backend restarts.
- Test signup and login on deployed environment.
- Test all required APIs on deployed environment.
- Test WebSocket connectivity on deployed environment.
- Verify CORS and cookie configuration.
- Write project README.
- Document local setup instructions.
- Document environment variables.
- Document API endpoints.
- Add architecture overview.
- Add screenshots or a demo video.
- Verify deployed URLs.
- Perform final submission checklist.

**Milestone:** Submission-ready Krikbuzz Live application.

## **11. Good-to-Have Features**

Only start these after all mandatory requirements are complete.

- Redis pub/sub for WebSocket scaling across two backend instances.
- Distributed simulator lock for multi-instance deployment.
- AI-generated innings summary with three highlights.
- Push notifications for wickets.
- PWA support.
- Offline scorecard.
- Voice-based Ask the Match.

## **12. Engineering Rules While Working**

1. Complete and verify one feature before moving to the next.
2. Keep business logic out of controllers.
3. Keep database operations inside service/repository layers.
4. Validate incoming requests at the API boundary.
5. Never trust frontend authorization or prediction-lock state.
6. Persist a ball before broadcasting it.
7. Treat `seq` as the source of truth for event ordering.
8. Calculate overs using legal deliveries only.
9. Keep AI operations independent of the critical live-scoring path.
10. Never generate match statistics from LLM assumptions.
11. Add tests for scoring and prediction edge cases.
12. Avoid adding infrastructure that does not help complete mandatory requirements.
13. Keep the application a modular monolith unless there is a clear reason to change.
14. Update this tracker whenever a task is completed and verified.

## **13. Final Definition of Done**

Krikbuzz Live is ready for submission when:

- Authentication works with fan/admin roles.
- Demo match `demo` runs continuously.
- At least one delivery is generated every three seconds.
- Every delivery is persisted with an increasing sequence number.
- Scoreboard values are accurate to the latest delivery.
- REST APIs return the required response contracts.
- WebSocket clients receive live events within one second.
- Reconnecting clients receive all missed balls in order.
- Predictions lock at over start and are scored correctly.
- Leaderboard reflects earned points.
- Chat is realtime, rate-limited, and moderated.
- Every ball receives asynchronous AI commentary.
- Ask the Match answers only from stored match data.
- Admin-only simulation is enforced server-side.
- Frontend works on mobile and desktop.
- Loading, empty, and error states are implemented.
- Critical flows have been tested.
- Application is deployed and documented.