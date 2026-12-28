"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:4000";

type Ball = {
  seq: number;
  batterRuns: number;
  extraRuns: number;
  totalRuns: number;
  extrasType: string;
  isWicket: boolean;
  commentary?: string | null;
};
type User = { id: string; name: string; email: string; role?: string };
type Innings = { inningsNumber: number; totalRuns: number; wickets: number; legalBalls: number; overs: string; runRate: number };
type Match = { id: string; team1: string; team2: string; status: string; innings: Innings[] };
type ChatMessage = { id: string; text: string; createdAt: string; user?: { name: string } };

function mergeChatMessages(messages: ChatMessage[], incoming: ChatMessage[]) {
  const messagesById = new Map(messages.map((item) => [item.id, item]));
  for (const message of incoming) messagesById.set(message.id, message);
  return Array.from(messagesById.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export default function Home() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<Array<{ name: string; points: number }>>([]);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [authOpen, setAuthOpen] = useState(false);
  const [tab, setTab] = useState<"play" | "chat" | "ask" | "leaderboard">("play");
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
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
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
      const innings = matches[0]?.innings[0];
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
  const innings = match?.innings[0];

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => setTab("play")}><span className="brand-mark">K</span> KRIKBUZZ</button>
        <div className="top-actions">
          {user ? <><span className="user-chip">{user.name}</span><button className="text-button" onClick={logout}>Logout</button></> :
            <button className="primary-button" onClick={() => setAuthOpen(true)}>Sign in</button>}
        </div>
      </header>

      {error && <div className="error-banner" role="alert">{error}<button aria-label="Dismiss" onClick={() => setError("")}>×</button></div>}

      <section className="match-card">
        {loading ? <div className="loading">Loading live match…</div> : <>
          <div className="live-row"><span className="live-pill"><i /> LIVE</span><span>T20 · Match Centre</span></div>
          <div className="scoreboard">
            <div className="team"><span className="flag">🇮🇳</span><strong>{match?.team1 ?? "India"}</strong></div>
            <div className="score"><strong>{innings?.totalRuns ?? 0}<small>/ {innings?.wickets ?? 0}</small></strong><span>{innings?.overs ?? "0.0"} overs</span></div>
            <div className="team right"><strong>{match?.team2 ?? "Pakistan"}</strong><span className="flag">🇵🇰</span></div>
          </div>
          <div className="match-meta"><span>Current run rate <b>{innings?.runRate?.toFixed(2) ?? "0.00"}</b></span><span>{balls.length} deliveries</span></div>
        </>}
      </section>

      <nav className="tabs" aria-label="Match sections">
        {(["play", "chat", "ask", "leaderboard"] as const).map((name) => (
          <button key={name} className={tab === name ? "active" : ""} onClick={() => setTab(name)}>
            {name === "play" ? "Match" : name === "chat" ? "Chat" : name === "ask" ? "Ask AI" : "Leaderboard"}
          </button>
        ))}
      </nav>

      {tab === "play" && <div className="content-grid">
        <section className="panel feed-panel">
          <div className="panel-heading"><h2>Ball by ball</h2><span>Latest first</span></div>
          <div className="ball-feed">
            {[...balls].reverse().slice(0, 12).map((ball) => (
              <article className="ball-row" key={ball.seq}>
                <span className={`ball ${ball.isWicket ? "wicket" : ball.batterRuns >= 4 ? "boundary" : ""}`}>
                  {ball.isWicket ? "W" : ball.totalRuns}
                </span>
                <div><strong>{ball.isWicket ? "Wicket" : ball.extrasType === "NONE" ? `${ball.totalRuns} runs` : ball.extrasType}</strong><p>{ball.commentary ?? `Delivery ${ball.seq}`}</p></div>
                <span className="seq">{ball.seq}</span>
              </article>
            ))}
            {balls.length === 0 && <div className="empty">Waiting for the first delivery…</div>}
          </div>
        </section>
        <aside className="side-stack">
          <section className="panel prediction-panel">
            <div className="panel-heading"><h2>Predict the over</h2><span>Next over</span></div>
            <div className="prediction-options" role="radiogroup" aria-label="Runs bucket">
              {["0-5", "6-10", "11+"].map((bucket) => <button key={bucket} role="radio" aria-checked={predictionBucket === bucket} className={predictionBucket === bucket ? "selected" : ""} onClick={() => setPredictionBucket(bucket)}>{bucket}<small>runs</small></button>)}
            </div>
            <button className="primary-button full" onClick={submitPrediction}>Submit prediction</button>
            {predictionStatus && <p className="status-text">{predictionStatus}</p>}
          </section>
          {user?.role === "ADMIN" && <section className="panel"><div className="panel-heading"><h2>Admin</h2></div><div className="admin-actions"><button onClick={() => controlSimulator("start")}>Start</button><button onClick={() => controlSimulator("stop")}>Stop</button></div></section>}
        </aside>
      </div>}

      {tab === "chat" && <section className="panel conversation-panel"><div className="panel-heading"><h2>Fan chat</h2><span>{chat.length} messages</span></div><div className="messages">{chat.map((message) => <article key={message.id}><b>{message.user?.name ?? "Fan"}</b><p>{message.text}</p></article>)}{chat.length === 0 && <div className="empty">No messages yet. Start the conversation.</div>}</div><form className="chat-form" onSubmit={sendChat}><input aria-label="Chat message" value={chatText} onChange={(event) => setChatText(event.target.value)} maxLength={500} placeholder="Say something…" /><button className="primary-button" type="submit">Send</button></form></section>}

      {tab === "ask" && <section className="panel ask-panel"><div className="panel-heading"><h2>Ask the match</h2><span>Grounded in live data</span></div><div className="suggestions">{["What is the current score?", "How many wickets have fallen?", "How many boundaries have been hit?", "What is the current run rate?"].map((text) => <button key={text} onClick={() => setQuestion(text)}>{text}</button>)}</div><form onSubmit={askQuestion} className="ask-form"><input aria-label="Ask a question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about the match…" /><button className="primary-button" type="submit">Ask</button></form>{answer && <div className="answer" role="status">{answer}</div>}</section>}

      {tab === "leaderboard" && <section className="panel"><div className="panel-heading"><h2>Leaderboard</h2><span>Prediction points</span></div><div className="leaderboard">{leaderboard.map((row, index) => <article key={row.name}><span className="rank">{index + 1}</span><b>{row.name}</b><strong>{row.points} pts</strong></article>)}{leaderboard.length === 0 && <div className="empty">No scored predictions yet.</div>}</div></section>}

      {authOpen && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Authentication"><form className="auth-modal" onSubmit={submitAuth}><button type="button" className="modal-close" aria-label="Close" onClick={() => setAuthOpen(false)}>×</button><h2>{authMode === "login" ? "Welcome back" : "Create account"}</h2>{authMode === "signup" && <label>Name<input name="name" required minLength={2} /></label>}<label>Email<input name="email" type="email" required /></label><label>Password<input name="password" type="password" required minLength={8} /></label><button className="primary-button full" type="submit">{authMode === "login" ? "Sign in" : "Create account"}</button><button type="button" className="switch-auth" onClick={() => setAuthMode(authMode === "login" ? "signup" : "login")}>{authMode === "login" ? "New fan? Create account" : "Already have an account? Sign in"}</button></form></div>}
    </main>
  );
}
