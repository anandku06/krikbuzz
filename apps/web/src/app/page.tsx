"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:4000";

type Ball = {
  seq: number;
  overNumber: number;
  deliveryNumber: number;
  batterRuns: number;
  extraRuns: number;
  totalRuns: number;
  extrasType: string;
  isWicket: boolean;
  commentary?: string | null;
};
type User = { id: string; name: string; email: string; role?: string };
type Innings = { inningsNumber: number; battingTeam: string; totalRuns: number; wickets: number; legalBalls: number; overs: string; runRate: number; isCompleted: boolean };
type Match = { id: string; team1: string; team2: string; status: string; innings: Innings[] };
type ChatMessage = { id: string; text: string; createdAt: string; user?: { name: string } };
type Section = "play" | "predictions" | "leaderboard" | "chat" | "ask";
type MatchView = "commentary" | "scorecard" | "chat";
type DeliveryFilter = "all" | "scoring" | "boundaries" | "wickets";

const icons = {
  match: "M3 12h4l3-7 4 14 3-7h4",
  predictions: "M12 3v3m0 12v3m9-9h-3M6 12H3m15.36-6.36-2.12 2.12M7.76 16.24l-2.12 2.12m12.72 0-2.12-2.12M7.76 7.76 5.64 5.64M15 9l-3 3-2-2-3 5",
  leaderboard: "M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0V4Zm0 2H4v2a4 4 0 0 0 4 4m9-6h3v2a4 4 0 0 1-4 4",
  chat: "M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z",
  ask: "M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2L12 3Zm7 12 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z",
  info: "M12 16v-4m0-4h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
} as const;

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>;
}

function teamCode(team: string) {
  const name = team.toLowerCase();
  if (name === "india") return "IN";
  if (name === "pakistan") return "PK";
  return team.slice(0, 2).toUpperCase();
}

function teamBadgeClass(team: string) {
  const name = team.toLowerCase();
  return name === "india" ? "india" : name === "pakistan" ? "pakistan" : "";
}

function mergeChatMessages(messages: ChatMessage[], incoming: ChatMessage[]) {
  const messagesById = new Map(messages.map((item) => [item.id, item]));
  for (const message of incoming) messagesById.set(message.id, message);
  return Array.from(messagesById.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export default function Home() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<Array<{ userId: string; name: string; points: number }>>([]);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [authOpen, setAuthOpen] = useState(false);
  const [authError, setAuthError] = useState("");
  const [tab, setTab] = useState<Section>("play");
  const [matchView, setMatchView] = useState<MatchView>("commentary");
  const [deliveryFilter, setDeliveryFilter] = useState<DeliveryFilter>("all");
  const [showAllBalls, setShowAllBalls] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [chatText, setChatText] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [predictionBucket, setPredictionBucket] = useState("6-10");
  const [predictionStatus, setPredictionStatus] = useState("");
  const lastSeq = useRef(0);

  useEffect(() => {
    const savedToken = localStorage.getItem("krikbuzz_token");
    const savedUser = localStorage.getItem("krikbuzz_user");
    if (savedToken) setToken(savedToken);
    if (savedUser) setUser(JSON.parse(savedUser));
  }, []);

  async function api(path: string, options: RequestInit = {}) {
    const headers = new Headers(options.headers);
    headers.set("Content-Type", "application/json");
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const response = await fetch(`${API_URL}${path}`, { ...options, headers });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? "Request failed");
    return data;
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        setLoading(true);
        const [matchData, ballData, leaderboardData, chatData] = await Promise.all([
          api("/api/matches"),
          api("/api/matches/demo/balls?since=0"),
          api("/api/matches/demo/leaderboard"),
          api("/api/matches/demo/chat"),
        ]);
        if (cancelled) return;
        setMatches(matchData.matches);
        setBalls(ballData.balls);
        setLeaderboard(leaderboardData.leaderboard);
        setChat((current) => mergeChatMessages(current, chatData.messages));
        if (ballData.balls.length) lastSeq.current = ballData.balls.at(-1).seq;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load match");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
  }, [token]);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let reconnect: ReturnType<typeof setTimeout>;
    let active = true;
    function connect() {
      if (!active) return;
      socket = new WebSocket(`${WS_URL}/ws?matchId=demo&since=${lastSeq.current}`);
      socket.onmessage = (event) => {
        const payload = JSON.parse(event.data);
        if (payload.type === "ball" && payload.seq > lastSeq.current) {
          lastSeq.current = payload.seq;
          setBalls((current) => [...current.filter((ball) => ball.seq !== payload.seq), payload].sort((a, b) => a.seq - b.seq));
          setMatches((current) => current.map((match) => {
            if (match.id !== "demo") return match;
            return { ...match, innings: match.innings.map((innings, index) =>
              index === 0 ? {
                ...innings,
                totalRuns: innings.totalRuns + payload.totalRuns,
                wickets: innings.wickets + (payload.isWicket ? 1 : 0),
                overs: `${Math.floor((Number(innings.overs.split(".")[0]) * 6 + (Number(innings.overs.split(".")[1]) + (payload.isLegal ? 1 : 0))) / 6)}.${(Number(innings.overs.split(".")[0]) * 6 + (Number(innings.overs.split(".")[1]) + (payload.isLegal ? 1 : 0))) % 6}`,
              } : innings,
            ) };
          }));
        } else if (payload.type === "commentary") {
          setBalls((current) => current.map((ball) => ball.seq === payload.ball.seq ? payload.ball : ball));
        } else if (payload.type === "chat") {
          setChat((current) => mergeChatMessages(current, [payload.message]));
        }
      };
      socket.onclose = () => {
        if (active) reconnect = setTimeout(connect, 1000);
      };
    }
    connect();
    return () => {
      active = false;
      clearTimeout(reconnect);
      socket?.close();
    };
  }, []);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError("");
    const form = new FormData(event.currentTarget);
    const body = authMode === "signup"
      ? { name: form.get("name"), email: form.get("email"), password: form.get("password") }
      : { email: form.get("email"), password: form.get("password") };
    try {
      const data = await api(`/api/auth/${authMode}`, { method: "POST", body: JSON.stringify(body) });
      setToken(data.token);
      setUser(data.user);
      localStorage.setItem("krikbuzz_token", data.token);
      localStorage.setItem("krikbuzz_user", JSON.stringify(data.user));
      setAuthOpen(false);
      setAuthError("");
      setError("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    }
  }

  function logout() {
    setToken("");
    setUser(null);
    localStorage.removeItem("krikbuzz_token");
    localStorage.removeItem("krikbuzz_user");
  }

  async function submitPrediction() {
    if (!token) { setAuthOpen(true); return; }
    try {
      const innings = matches.find((item) => item.id === "demo")?.innings.find((item) => !item.isCompleted)
        ?? matches.find((item) => item.id === "demo")?.innings[0];
      const over = innings ? Math.floor((innings.legalBalls ?? 0) / 6) + 1 : 1;
      await api("/api/matches/demo/predictions", {
        method: "POST",
        body: JSON.stringify({ innings: 1, over, bucket: predictionBucket }),
      });
      setPredictionStatus(`Prediction submitted: ${predictionBucket} for over ${over}`);
    } catch (err) {
      setPredictionStatus(err instanceof Error ? err.message : "Prediction failed");
    }
  }

  async function sendChat(event: FormEvent) {
    event.preventDefault();
    if (!token) { setAuthOpen(true); return; }
    try {
      const data = await api("/api/matches/demo/chat", { method: "POST", body: JSON.stringify({ text: chatText }) });
      setChat((current) => mergeChatMessages(current, [data.message]));
      setChatText("");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to send message"); }
  }

  async function askQuestion(event: FormEvent) {
    event.preventDefault();
    if (!token) { setAuthOpen(true); return; }
    setAnswer("");
    try {
      const data = await api("/api/matches/demo/ask", { method: "POST", body: JSON.stringify({ question }) });
      setAnswer(data.answer);
    } catch (err) { setAnswer(err instanceof Error ? err.message : "Unable to answer"); }
  }

  async function controlSimulator(action: "start" | "stop") {
    try { await api("/api/matches/demo/simulate", { method: "POST", body: JSON.stringify({ action }) }); }
    catch (err) { setError(err instanceof Error ? err.message : "Admin action failed"); }
  }

  const match = matches.find((item) => item.id === "demo");
  const innings = match?.innings.find((item) => !item.isCompleted) ?? match?.innings[0];
  const team1Innings = match?.innings.find((item) => item.battingTeam === match.team1);
  const team2Innings = match?.innings.find((item) => item.battingTeam === match.team2);
  const currentOver = innings ? Math.floor(innings.legalBalls / 6) + 1 : 1;
  const predictionClosed = Boolean(innings && (innings.isCompleted || innings.legalBalls >= 120));
  const pageHeading = tab === "play" ? "Match Centre"
    : tab === "predictions" ? "Predictions"
      : tab === "leaderboard" ? "Leaderboard"
        : tab === "chat" ? "Fan Chat" : "Ask the Match";
  const visibleBalls = [...balls].reverse().filter((ball) => {
    if (deliveryFilter === "scoring") return ball.totalRuns > 0;
    if (deliveryFilter === "boundaries") return ball.batterRuns >= 4;
    if (deliveryFilter === "wickets") return ball.isWicket;
    return true;
  });
  const shownBalls = showAllBalls ? visibleBalls : visibleBalls.slice(0, 6);

  const predictionCard = (
    <section className="widget prediction-widget">
      <div className="widget-heading"><div className="widget-icon"><Icon name="predictions" /></div><h2>Predict the Over</h2><span className={`open-badge ${predictionClosed ? "closed-badge" : ""}`}>{predictionClosed ? "Closed" : "Open"}</span></div>
      {predictionClosed ? <><p className="widget-copy">No more overs are open for predictions.</p><button className="widget-footnote prediction-results-link" onClick={() => setTab("predictions")}><span aria-hidden="true">◷</span> See your predictions.</button></> : <>
        <p className="widget-copy">How many runs will be scored in <strong>over {currentOver}</strong>?</p>
        <div className="prediction-options" role="radiogroup" aria-label="Runs bucket">
          {["0-5", "6-10", "11+"].map((bucket) => <button key={bucket} role="radio" aria-checked={predictionBucket === bucket} className={predictionBucket === bucket ? "selected" : ""} onClick={() => setPredictionBucket(bucket)}>{bucket}<small>runs</small></button>)}
        </div>
        <button className="primary-button full" onClick={submitPrediction}>{token ? "Lock in prediction" : "Join to predict"} <span aria-hidden="true">→</span></button>
        {predictionStatus && <p className="status-text">{predictionStatus}</p>}
        <p className="widget-footnote"><span aria-hidden="true">◷</span> Locks when over {currentOver} begins</p>
      </>}
    </section>
  );

  const askCard = (
    <section className="widget ask-widget">
      <div className="widget-heading"><div className="widget-icon"><Icon name="ask" /></div><h2>Ask the Match</h2><span className="demo-badge">DEMO</span></div>
      <p className="widget-copy">Get quick answers about the score, momentum, and what’s happening on the pitch.</p>
      <div className="quick-questions">
        {["Current run rate?", "Last over runs?"].map((text) => <button key={text} onClick={() => { setQuestion(text); setTab("ask"); }}>{text}</button>)}
      </div>
      <button className="text-link" onClick={() => setTab("ask")}>Ask about the match <span aria-hidden="true">→</span></button>
    </section>
  );

  const leaderboardPreview = (
    <section className="widget leaderboard-widget">
      <div className="widget-heading"><div className="widget-icon"><Icon name="leaderboard" /></div><h2>Fan Leaderboard</h2><button className="text-link" onClick={() => setTab("leaderboard")}>View all <span aria-hidden="true">›</span></button></div>
      <div className="leaderboard-preview">
        {leaderboard.slice(0, 3).map((row, index) => (
          <article key={row.userId ?? row.name}><span className="preview-rank">{index + 1}</span><span className="avatar">{row.name.slice(0, 2).toUpperCase()}</span><b>{row.name}</b><strong>{row.points} pts</strong></article>
        ))}
        {leaderboard.length === 0 && <p className="widget-empty">Leaderboard updates as predictions are scored.</p>}
      </div>
    </section>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setTab("play")}><span className="brand-mark">K</span><span>Krikbuzz <b>Live</b></span></button>
        <div className="sidebar-label">Workspace</div>
        <nav className="side-nav" aria-label="Workspace">
          {([
            ["play", "Match Centre", "match"],
            ["predictions", "Predictions", "predictions"],
            ["leaderboard", "Leaderboard", "leaderboard"],
            ["chat", "Fan Chat", "chat"],
            ["ask", "Ask the Match", "ask"],
          ] as const).map(([section, label, icon]) => (
            <button key={section} className={`side-link ${tab === section ? "active" : ""}`} onClick={() => setTab(section)}>
              <Icon name={icon} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="match-status-card"><span className="status-dot" /><div><b>Demo Match</b><small>Browser simulation</small></div></div>
      </aside>

      <div className="workspace-main">
        <header className="topbar">
          <div className="breadcrumb"><span>Live Cricket</span><b>›</b><strong>{pageHeading}</strong></div>
          <div className="top-actions">
            <span className="simulation-status"><i /> Simulation</span>
            {user ? <><span className="user-chip">{user.name}</span><button className="text-button" onClick={logout}>Logout</button></> :
              <button className="join-button" onClick={() => { setAuthMode("signup"); setAuthOpen(true); }}><span aria-hidden="true">♙</span> Join the demo</button>}
          </div>
        </header>

        <main className="page-content">
          {error && <div className="error-banner" role="alert">{error}<button aria-label="Dismiss" onClick={() => setError("")}>×</button></div>}

          <section className="page-intro">
            <div><p className="eyebrow"><i /> T20 INTERNATIONAL</p><h1>{pageHeading}</h1><p>{tab === "ask" ? "Ask questions about this simulated match." : "Follow every ball, make your picks, and join the conversation."}</p></div>
            {user?.role === "ADMIN" && <div className="admin-actions"><button onClick={() => controlSimulator("start")}>Start simulation</button><button onClick={() => controlSimulator("stop")}>Stop</button></div>}
          </section>

          <section className="match-card">
            <div className="match-card-top"><span className="live-pill"><i /> LIVE DEMO</span><span>T20&nbsp; · &nbsp;Live match</span></div>
            {loading ? <div className="loading">Loading live match…</div> : (
              <>
                <div className="scoreboard">
                  <div className="team-block"><div className="team-identity"><span className={`team-flag ${teamBadgeClass(match?.team1 ?? "India")}`}>{teamCode(match?.team1 ?? "India")}</span><div><small>{match?.team1.slice(0, 3).toUpperCase() ?? "IND"}</small><b>{match?.team1 ?? "India"}</b></div></div><strong className="team-score">{team1Innings ? `${team1Innings.totalRuns}/${team1Innings.wickets}` : "—/—"}</strong><span className="team-overs">{team1Innings ? `${team1Innings.overs} overs` : "Yet to bat"}</span></div>
                  <div className="versus">VS</div>
                  <div className="team-block team-block-right"><div className="team-identity"><span className={`team-flag ${teamBadgeClass(match?.team2 ?? "Pakistan")}`}>{teamCode(match?.team2 ?? "Pakistan")}</span><div><small>{match?.team2.slice(0, 3).toUpperCase() ?? "PAK"}</small><b>{match?.team2 ?? "Pakistan"}</b></div></div><strong className="team-score">{team2Innings ? `${team2Innings.totalRuns}/${team2Innings.wickets}` : "—/—"}</strong><span className="team-overs">{team2Innings ? `${team2Innings.overs} overs` : "Yet to bat"}</span></div>
                </div>
                <p className="match-summary">{innings ? <><b>{innings.battingTeam}</b> {innings.totalRuns}/{innings.wickets} after <b>{innings.overs}</b> overs</> : "Waiting for the match to begin"}</p>
                <div className="match-meta"><span>CRR <b>{innings?.runRate?.toFixed(2) ?? "0.00"}</b></span><span>OVERS <b>{innings?.overs ?? "0.0"}</b></span><span>DELIVERIES <b>{balls.length}</b></span><span className="recent-over"><span>This over</span>{balls.slice(-6).map((ball) => <i key={ball.seq} className={ball.isWicket ? "wicket-dot" : ball.batterRuns >= 4 ? "boundary-dot" : ""}>{ball.isWicket ? "W" : ball.totalRuns}</i>)}</span></div>
              </>
            )}
          </section>

          {tab === "play" && (
            <>
              <nav className="match-view-tabs" aria-label="Match details">
                {(["commentary", "scorecard", "chat"] as const).map((view) => <button key={view} className={matchView === view ? "active" : ""} onClick={() => setMatchView(view)}>{view === "commentary" ? "Commentary" : view === "scorecard" ? "Scorecard" : "Fan Chat"}</button>)}
              </nav>
              <div className="content-grid">
                <section className="main-panel">
                  {matchView === "commentary" && <>
                    <div className="panel-heading"><h2><span className="heading-accent">◖</span> Ball-by-Ball</h2><label className="delivery-select"><span className="sr-only">Filter deliveries</span><select value={deliveryFilter} onChange={(event) => setDeliveryFilter(event.target.value as DeliveryFilter)}><option value="all">All deliveries</option><option value="scoring">Scoring shots</option><option value="boundaries">Boundaries</option><option value="wickets">Wickets</option></select></label></div>
                    <div className="ball-feed">
                      {shownBalls.map((ball) => {
                        const description = ball.isWicket ? "Wicket" : ball.totalRuns === 0 ? "Dot ball" : ball.extrasType === "NONE" ? `${ball.totalRuns} ${ball.totalRuns === 1 ? "run" : "runs"}` : ball.extrasType.replaceAll("_", " ");
                        return <article className="ball-row" key={ball.seq}><span className="delivery-over">{ball.overNumber}.{ball.deliveryNumber}</span><span className={`ball ${ball.isWicket ? "wicket" : ball.batterRuns >= 4 ? "boundary" : ""}`}>{ball.isWicket ? "W" : ball.totalRuns}</span><div className="delivery-copy"><strong className={ball.batterRuns >= 4 && !ball.isWicket ? "boundary-text" : ""}>{ball.batterRuns >= 4 && !ball.isWicket ? `${description}!` : description}</strong><p>{ball.commentary ?? (ball.isWicket ? "A wicket falls." : ball.totalRuns === 0 ? "Defended back down the pitch. No run." : "Worked into the deep. They turn quickly and come back for two.")}</p></div><span className="latest-tag">{ball.seq === balls.at(-1)?.seq ? "LATEST" : ""}</span></article>;
                      })}
                      {shownBalls.length === 0 && <div className="empty">{balls.length ? "No deliveries match this filter." : "Waiting for the first delivery…"}</div>}
                    </div>
                    {visibleBalls.length > 6 && <button className="show-more" onClick={() => setShowAllBalls((current) => !current)}>{showAllBalls ? "Show fewer deliveries" : "Show older deliveries"} <span aria-hidden="true">{showAllBalls ? "↑" : "↓"}</span></button>}
                  </>}
                  {matchView === "scorecard" && <>
                    <div className="panel-heading"><h2><span className="heading-accent">▥</span> Innings Scorecard</h2></div>
                    <div className="scorecard-list">
                      {match ? [match.team1, match.team2].map((team) => {
                        const teamInnings = match.innings.find((item) => item.battingTeam === team);
                        return <article className="scorecard-team-row" key={team}>
                          <div className="scorecard-team"><span className={`scorecard-team-logo ${teamBadgeClass(team)}`}>{teamCode(team)}</span><b>{team}</b></div>
                          {teamInnings ? <div className="scorecard-team-stats"><strong>{teamInnings.totalRuns}/{teamInnings.wickets}</strong><span>{teamInnings.overs} ov&nbsp; · &nbsp;{teamInnings.runRate.toFixed(2)} RR</span></div> : <span className="yet-to-bat">Yet to bat</span>}
                        </article>;
                      }) : <div className="empty">Scorecard is not available yet.</div>}
                      <p className="scorecard-note">Team totals and run rates are shown. Individual player figures aren’t tracked in this demo.</p>
                    </div>
                  </>}
                  {matchView === "chat" && <><div className="panel-heading"><h2>Fan Chat</h2><span>{chat.length} messages</span></div><div className="messages">{chat.map((message) => <article key={message.id}><b>{message.user?.name ?? "Fan"}</b><p>{message.text}</p><time>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></article>)}{chat.length === 0 && <div className="empty">No messages yet. Start the conversation.</div>}</div><form className="chat-form" onSubmit={sendChat}><input aria-label="Chat message" value={chatText} onChange={(event) => setChatText(event.target.value)} maxLength={500} placeholder={token ? "Say something…" : "Join to join the conversation"} /><button className="primary-button" type="submit">Send <span aria-hidden="true">↑</span></button></form></>}
                </section>
                <aside className="side-stack">{predictionCard}{askCard}{leaderboardPreview}</aside>
              </div>
            </>
          )}

          {tab === "predictions" && <div className="single-section"><div className="section-lead"><span className="eyebrow">YOUR MATCH PICKS</span><h2>Call the over before it happens.</h2><p>Make your prediction while the over is still open and see how your picks stack up.</p></div>{predictionCard}</div>}
          {tab === "ask" && <div className="ask-layout">
            <section className="widget ask-main-card">
              <div className="widget-heading"><div className="widget-icon"><Icon name="ask" /></div><h2>Ask the Match</h2><span className="demo-badge">DEMO</span></div>
              <p className="widget-copy">Get quick answers about the score, momentum, and what’s happening on the pitch.</p>
              <div className="quick-questions">
                {["Current run rate?", "Last over runs?"].map((text) => <button key={text} onClick={() => setQuestion(text)}>{text}</button>)}
              </div>
              <form onSubmit={askQuestion} className="ask-form ask-main-form">
                <input aria-label="Ask a question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about the match…" />
                <button className="ask-submit" type="submit" aria-label="Submit question">→</button>
              </form>
              {answer && <div className="answer" role="status">{answer}</div>}
            </section>
            <aside className="widget about-preview">
              <div className="widget-heading"><div className="widget-icon"><Icon name="info" /></div><h2>About this preview</h2></div>
              <p>Answers use this match’s score and delivery data. A configured AI provider may help generate responses, but answers stay grounded in the available match context.</p>
            </aside>
          </div>}
          {tab === "chat" && <section className="panel conversation-panel"><div className="panel-heading"><h2>Fan Chat</h2><span>{chat.length} messages</span></div><div className="messages">{chat.map((message) => <article key={message.id}><b>{message.user?.name ?? "Fan"}</b><p>{message.text}</p><time>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></article>)}{chat.length === 0 && <div className="empty">No messages yet. Start the conversation.</div>}</div><form className="chat-form" onSubmit={sendChat}><input aria-label="Chat message" value={chatText} onChange={(event) => setChatText(event.target.value)} maxLength={500} placeholder={token ? "Say something…" : "Join to join the conversation"} /><button className="primary-button" type="submit">Send <span aria-hidden="true">↑</span></button></form></section>}
          {tab === "leaderboard" && <section className="panel full-leaderboard"><div className="panel-heading"><h2>Fan Leaderboard</h2><span>Prediction points</span></div><div className="leaderboard">{leaderboard.map((row, index) => <article key={row.userId ?? row.name}><span className="rank">{String(index + 1).padStart(2, "0")}</span><span className="avatar">{row.name.slice(0, 2).toUpperCase()}</span><b>{row.name}</b><strong>{row.points} pts</strong></article>)}{leaderboard.length === 0 && <div className="empty">No scored predictions yet. Make a pick and climb the table.</div>}</div></section>}
        </main>
      </div>

      {authOpen && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Authentication"><form className="auth-modal" onSubmit={submitAuth}>
        <button type="button" className="modal-close" aria-label="Close" onClick={() => { setAuthOpen(false); setAuthError(""); }}>×</button>
        <h2>{authMode === "login" ? "Welcome back" : "Join the demo"}</h2>
        <p>{authMode === "login" ? "Sign in to make predictions and chat live." : "Create an account to join the match conversation."}</p>
        {authError && <div className="auth-error" role="alert">{authError}</div>}
        {authMode === "signup" && <label>Name<input name="name" required minLength={2} placeholder="Your name" /></label>}
        <label>Email<input name="email" type="email" required placeholder="you@example.com" /></label>
        <label>Password<input name="password" type="password" required minLength={8} placeholder="At least 8 characters" /></label>
        <button className="primary-button full" type="submit">{authMode === "login" ? "Sign in" : "Create account"}</button>
        <button type="button" className="switch-auth" onClick={() => { setAuthMode(authMode === "login" ? "signup" : "login"); setAuthError(""); }}>{authMode === "login" ? "New fan? Create account" : "Already have an account? Sign in"}</button>
      </form></div>}
    </div>
  );
}
