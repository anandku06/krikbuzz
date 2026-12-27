# **Krikbuzz Live — Product Requirements Document**

**Product:** Krikbuzz Live\
**Category:** Real-time Cricket Match Centre with AI\
**Version:** 1.0\
**Status:** In Development

## **1. Product Overview**

Krikbuzz Live is a real-time cricket match centre designed to provide fans with a unified experience for following a live cricket match.

The application will deliver live scores, ball-by-ball updates, AI-generated commentary, predictions, leaderboards, fan chat, and an AI-powered match assistant.

The primary objective is to ensure that every connected fan receives accurate match updates in near real time, while users who temporarily lose connectivity can reconnect and retrieve every missed delivery in the correct order.

The application will include an always-live simulated match with the fixed match ID `demo`.

## **2. Problem Statement**

Cricket fans expect live match information to be:

- Fast: Score updates should reach connected users within one second.
- Accurate: Every delivery must be reflected correctly in the scoreboard.
- Reliable: Users should not miss deliveries after network interruptions.
- Interactive: Fans should be able to predict outcomes, compete on leaderboards, and interact through chat.
- Intelligent: Fans should be able to receive contextual commentary and ask questions about the match.

Krikbuzz Live aims to combine these experiences into one mobile-first application.

## **3. Product Goals**

### **Primary Goals**

1. Deliver real-time cricket scores and ball-by-ball updates.
2. Maintain an accurate and persistent record of every delivery.
3. Support reliable WebSocket connections and reconnect recovery.
4. Allow authenticated fans to participate in over-based predictions.
5. Provide a live leaderboard based on prediction accuracy.
6. Enable real-time fan chat with rate limiting and AI moderation.
7. Generate AI commentary without delaying live score updates.
8. Provide match-related answers grounded in stored match data.
9. Deliver a responsive and accessible user experience.

### **Non-Goals**

The initial release will not focus on:

- Integrating official external cricket data providers.
- Building a microservices architecture.
- Push notifications.
- Full offline PWA functionality.
- Voice-based match interactions.
- Advanced AI innings summaries.
- Multi-instance WebSocket scaling unless time permits.

## **4. Target Users**

### **4.1 Fan**

A regular cricket viewer who wants to:

- Follow a live match.
- View the current score and ball-by-ball updates.
- Read AI-generated commentary.
- Predict runs for upcoming overs.
- View their prediction performance.
- Compete with other fans.
- Participate in match-specific chat.
- Ask questions about match statistics.

### **4.2 Admin**

A privileged user responsible for controlling the demo match simulation.

An admin can:

- Access administrative simulation functionality.
- Trigger the match simulation endpoint.

Administrative permissions must be enforced by the backend, not merely hidden in the frontend.

## **5. Core Features and Functional Requirements**

### **5.1 Authentication and Authorization**

**Description:** Users must be able to create accounts and authenticate securely.

Functional requirements:

- Users can sign up using name, email, and password.
- Existing users can log in using email and password.
- The application returns an authentication token after successful authentication.
- Protected endpoints require Bearer token authentication.
- The system supports two roles: `FAN` and `ADMIN`.
- Role-based access must be enforced server-side.

**Acceptance criteria:**

- Duplicate email registrations are rejected.
- Invalid credentials cannot authenticate.
- Unauthenticated users cannot access protected functionality.
- Fans cannot access admin-only functionality.
- Valid authenticated users can access permitted endpoints.

### **5.2 Live Match Centre**

**Description:** Users can view match information and the current scoreboard.

Functional requirements:

- The application must provide a live demo match with ID `demo`.
- Match information must include participating teams and match status.
- The scoreboard must display:
  - Total runs.
  - Wickets.
  - Overs.
  - Run rate.
- Match information must be persisted.
- Scoreboard values must remain accurate after every delivery.

**Scoring requirements:**

- Total runs = batter runs + extra runs.
- Wickets must reflect valid wicket events.
- Only legal deliveries increment the legal-ball count.
- Overs must use cricket notation.
- Run rate must be calculated using legal deliveries.

For example, nine legal deliveries must be displayed as `1.3` overs, not `1.5`.

### **5.3 Ball Simulator**

**Description:** A backend simulator continuously generates deliveries for the demo match.

Functional requirements:

- The simulator must operate on the `demo` match.
- At least one delivery must be generated every three seconds.
- The simulator must continue running indefinitely.
- Every generated delivery must be persisted.
- Every delivery must receive an increasing match-wide sequence number.
- Scoreboard state must be updated after each delivery.
- The simulator must continue from persisted match state after a server restart.

**Acceptance criteria:**

- Deliveries are generated continuously.
- Every persisted delivery has a unique sequence number within its match.
- Scoreboard calculations are correct.
- A failed database operation must not produce a broadcast of an unpersisted delivery.

### **5.4 Ball-by-Ball Feed**

**Description:** Users can retrieve the complete delivery history or fetch deliveries after a particular sequence number.

Functional requirements:

- Every delivery must be stored in persistent storage.
- Every delivery must contain a unique increasing `seq` within its match.
- Users can retrieve all deliveries after a specified sequence number.
- Results must be returned in ascending sequence order.

**Acceptance criteria:**

- `since` is treated as an exclusive cursor.
- A request with `since=10` returns deliveries with `seq > 10`.
- Invalid sequence values are rejected.
- Unknown match IDs return an appropriate not-found response.

### **5.5 Real-Time Updates and Reconnection**

**Description:** The application must distribute live deliveries to every connected fan following a match.

Functional requirements:

- A WebSocket endpoint must be available at `/ws`.
- Clients subscribe using a match ID.
- Clients provide their last received sequence number through `since`.
- Every live ball event must contain:
  - `type: "ball"`
  - An increasing integer `seq`.
  - Delivery information.
- Live updates must reach connected clients within one second.
- Reconnecting clients must receive all missed deliveries in order before receiving new live events.

**Acceptance criteria:**

- Multiple clients connected to the same match receive the same live deliveries.
- Reconnection does not result in missing deliveries.
- Deliveries are received in ascending sequence order.
- Duplicate deliveries can be identified and discarded using their sequence numbers.

### **5.6 Predictions**

**Description:** Fans can predict the total runs scored during an upcoming over.

Available prediction buckets:

- `0-5`
- `6-10`
- `11+`

Functional requirements:

- Fans can submit a prediction before an over starts.
- A fan can submit only one prediction per innings and over.
- Predictions must be locked when the corresponding over starts.
- Predictions must be evaluated after the over is completed.
- Prediction points must be awarded according to accuracy.

**Scoring rules:**

| Prediction result | Points |
| ----------------- | ------ |
| Exact bucket      | 10     |
| Adjacent bucket   | 3      |
| Incorrect bucket  | 0      |

**Acceptance criteria:**

- Users cannot submit duplicate predictions for the same over.
- Users cannot modify predictions after the over starts.
- Predictions are evaluated after over completion.
- Points are persisted and reflected in the leaderboard.

### **5.7 Leaderboard**

**Description:** A leaderboard displays fan rankings based on prediction performance.

Functional requirements:

- The leaderboard must be available for each match.
- Users must be ranked using accumulated prediction points.
- Correct and adjacent predictions must contribute to the user's score.
- Leaderboard information must reflect evaluated predictions.

**Acceptance criteria:**

- Users with higher points rank above users with lower points.
- Updated prediction scores are reflected in the leaderboard.
- Leaderboard data is retrieved from persistent records.

### **5.8 Fan Chat**

**Description:** Authenticated fans can communicate with other fans following the same match.

Functional requirements:

- Users can submit match-specific chat messages.
- Messages must be persisted.
- Messages must be distributed to connected users in real time.
- Chat must enforce a rate limit of five messages per ten seconds.
- AI moderation must evaluate messages before they are accepted.
- Abusive messages must be rejected with HTTP `422`.

**Acceptance criteria:**

- Unauthenticated users cannot submit messages.
- Messages are associated with their author and match.
- Users exceeding the rate limit are restricted.
- Moderated abusive messages are not published.
- Accepted messages are persisted and broadcast.

### **5.9 AI Commentary**

**Description:** The system generates a one-line AI commentary for every delivery.

Functional requirements:

- Commentary must be generated using delivery data only.
- Commentary generation must happen asynchronously.
- Commentary generation must never block the live scoreboard or ball feed.
- Generated commentary should be associated with the corresponding delivery.
- AI failures must not interrupt the live match.

**Acceptance criteria:**

- Every delivery triggers a commentary generation attempt.
- Commentary does not delay ball broadcasting.
- Commentary must not invent player names, match conditions, or statistics that are absent from the supplied data.
- Commentary generation failures must be handled without stopping the simulator.

### **5.10 Ask the Match**

**Description:** Users can ask natural-language questions about the ongoing match.

Example questions:

- Who is the top scorer?
- How many wickets have fallen?
- What is the current run rate?
- How many boundaries have been hit?
- How many runs were scored in the last over?

Functional requirements:

- Users can submit a question for a particular match.
- The system must retrieve relevant information from stored match data.
- The LLM must generate an answer using the retrieved information.
- The system must not invent statistics.
- Questions that cannot be answered using available data must receive an appropriate refusal.

**Acceptance criteria:**

- Answers are grounded in stored match data.
- Unsupported statistics are never fabricated.
- Questions about unavailable information receive a clear response.
- Successful requests return an answer in the required response format.

### **5.11 Admin Simulation Control**

**Description:** Administrators can access the match simulation endpoint.

Functional requirements:

- The endpoint must be available at `POST /api/matches/:id/simulate`.
- Only authenticated administrators can access it.
- Fan accounts must be rejected.
- Authorization must be validated by the backend.

**Acceptance criteria:**

- Admin requests are authorized.
- Fan requests receive HTTP `403`.
- Unauthenticated requests are rejected.

## **6. API Contract**

The following API contracts must be implemented as specified.

| Method | Endpoint                             | Description                          |
| ------ | ------------------------------------ | ------------------------------------ |
| GET    | `/api/health`                        | Health check                         |
| POST   | `/api/auth/signup`                   | Register a user                      |
| POST   | `/api/auth/login`                    | Authenticate a user                  |
| GET    | `/api/matches`                       | Retrieve matches                     |
| GET    | `/api/matches/:id/balls?since=<seq>` | Retrieve deliveries after a sequence |
| WS     | `/ws?matchId=<id>&since=<seq>`       | Subscribe to live match updates      |
| POST   | `/api/matches/:id/predictions`       | Submit an over prediction            |
| GET    | `/api/matches/:id/leaderboard`       | Retrieve match leaderboard           |
| POST   | `/api/matches/:id/chat`              | Submit a chat message                |
| POST   | `/api/matches/:id/ask`               | Ask a question about the match       |
| POST   | `/api/matches/:id/simulate`          | Admin-only simulation control        |

### **Required Request and Response Shapes**

**Health check**

Response:

```json
{
  "status": "ok"
}
```

**Signup**

Request:

```json
{
  "email": "fan@example.com",
  "password": "password",
  "name": "Cricket Fan"
}
```

**Login**

Request:

```json
{
  "email": "fan@example.com",
  "password": "password"
}
```

Signup and login response:

```json
{
  "token": "jwt-token",
  "user": {
    "id": "user-id",
    "name": "Cricket Fan",
    "email": "fan@example.com"
  }
}
```

**Retrieve balls**

Request:

```http
GET /api/matches/demo/balls?since=10
```

Response:

```json
{
  "balls": []
}
```

**WebSocket ball event**

```json
{
  "type": "ball",
  "seq": 11
}
```

The actual event must also include the persisted delivery information.

**Prediction**

Request:

```json
{
  "innings": 1,
  "over": 7,
  "bucket": "6-10"
}
```

**Chat**

Request:

```json
{
  "text": "What a fantastic over!"
}
```

**Ask the Match**

Request:

```json
{
  "question": "What is the current score?"
}
```

Response:

```json
{
  "answer": "The current score is..."
}
```

## **7. Non-Functional Requirements**

### **7.1 Performance**

- Live ball updates must reach connected clients within one second.
- The simulator must generate at least one delivery every three seconds.
- AI commentary must not block live feed delivery.
- Match and ball retrieval APIs should return promptly.

### **7.2 Reliability**

- Every delivery must be persisted before being broadcast.
- Sequence numbers must remain unique within a match.
- Reconnection must recover missed deliveries.
- Scoreboard calculations must be consistent with persisted delivery data.
- AI service failures must not interrupt core match functionality.

### **7.3 Security**

- Passwords must be stored securely as hashes.
- Protected endpoints must validate authentication.
- Roles must be enforced server-side.
- Admin functionality must not be accessible to fan accounts.
- Chat must enforce server-side rate limiting.
- Input must be validated before processing.

### **7.4 Scalability**

The initial implementation may run as a single backend instance.

The architecture should allow future expansion to:

- Multiple WebSocket instances.
- Redis Pub/Sub for event distribution.
- Distributed rate limiting.
- Background AI processing.

### **7.5 Accessibility and Usability**

- The interface must be mobile-first and responsive.
- Loading states must be provided.
- Empty states must be provided.
- Error states must be handled.
- Basic keyboard navigation must be supported.
- Screen-reader accessibility basics must be considered.

## **8. Product Interface Requirements**

The application should provide the following major screens or sections:

| Screen / Section  | Key functionality                         |
| ----------------- | ----------------------------------------- |
| Landing           | Live match entry point and authentication |
| Match Centre      | Teams, score, wickets, overs, run rate    |
| Ball-by-Ball Feed | Delivery history and AI commentary        |
| Predictions       | Prediction selection and status           |
| Leaderboard       | Fan rankings and points                   |
| Fan Chat          | Match-specific realtime messaging         |
| Ask the Match     | AI-powered question and answer interface  |
| Admin             | Simulation controls                       |

### **UI Principles**

- The live scoreboard should be the most prominent element.
- Live updates should appear without page refreshes.
- Predictions should clearly indicate open, locked, and evaluated states.
- Chat should display messages in a readable chronological feed.
- The Ask the Match interface should support conversational interaction.
- Mobile navigation should remain simple and accessible.

## **9. Success Criteria**

The product will be considered functionally successful when:

1. Users can register and log in.
2. Fan and admin permissions are enforced correctly.
3. The `demo` match continuously generates deliveries.
4. Every delivery is persisted with an increasing sequence number.
5. The scoreboard is accurate after every delivery.
6. Connected clients receive live updates within one second.
7. Reconnecting clients recover all missed deliveries in order.
8. Fans can submit valid predictions before an over starts.
9. Predictions are locked and scored correctly.
10. The leaderboard reflects prediction points.
11. Fans can chat in real time with rate limiting and AI moderation.
12. AI commentary is generated without blocking live updates.
13. Ask the Match answers using stored data and refuses unsupported questions.
14. Admin-only simulation functionality is protected.
15. The application works responsively and provides loading, empty, and error states.

## **10. Future Enhancements**

The following features are optional enhancements and are not part of the initial mandatory scope:

- Redis Pub/Sub for scaling WebSocket communication across two instances.
- AI-generated innings summaries with three highlights.
- Push notifications for wickets.
- Offline PWA scorecard.
- Voice-based Ask the Match.
