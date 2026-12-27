import type { WebSocket } from "ws";
import { prisma } from "../../config/database";

type BufferedEvent = { type: "ball"; seq: number };
type MatchClient = WebSocket & {
  matchId?: string;
  since?: number;
  catchupPending?: boolean;
  buffer?: BufferedEvent[];
};

const subscriptions = new Map<string, Set<MatchClient>>();

export function subscribeMatchClient(matchId: string, client: MatchClient) {
  client.matchId = matchId;
  const clients = subscriptions.get(matchId) ?? new Set<MatchClient>();
  clients.add(client);
  subscriptions.set(matchId, clients);
}

export function unsubscribeMatchClient(client: MatchClient) {
  if (!client.matchId) return;
  const clients = subscriptions.get(client.matchId);
  clients?.delete(client);
  if (clients?.size === 0) subscriptions.delete(client.matchId);
}

export function broadcastBall(matchId: string, ball: unknown) {
  const ballObject = (ball as object) ?? {};
  const seq = typeof (ballObject as { seq?: unknown }).seq === "number"
    ? (ballObject as { seq: number }).seq
    : -1;
  for (const client of subscriptions.get(matchId) ?? []) {
    if (client.catchupPending) {
      client.buffer ??= [];
      if (!client.buffer.some((event) => event.seq === seq)) {
        client.buffer.push({ type: "ball", seq, ...ballObject });
      }
      continue;
    }
    const event = JSON.stringify({ type: "ball", ...ballObject });
    if (client.readyState === client.OPEN) client.send(event);
  }
}

export function broadcastChat(matchId: string, message: unknown) {
  const event = JSON.stringify({ type: "chat", message });
  for (const client of subscriptions.get(matchId) ?? []) {
    if (client.readyState === client.OPEN) client.send(event);
  }
}

export function broadcastCommentary(matchId: string, ball: unknown) {
  const event = JSON.stringify({ type: "commentary", ball });
  for (const client of subscriptions.get(matchId) ?? []) {
    if (client.readyState === client.OPEN) client.send(event);
  }
}

export async function getMatchCatchup(matchId: string, since: number) {
  return prisma.ball.findMany({
    where: { matchId, seq: { gt: since } },
    orderBy: { seq: "asc" },
  });
}
