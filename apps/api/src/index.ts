import app from "./app";
import { prisma } from "./config/database";
import { env } from "./config/env";
import { WebSocketServer, WebSocket } from "ws";
import { startSimulator, stopSimulator } from "./modules/matches/simulator.service";
import { subscribeMatchClient, unsubscribeMatchClient, getMatchCatchup } from "./modules/matches/websocket.service";
import http from "http";

const PORT = env.PORT;

async function bootstrap() {
  try {
    await prisma.$connect();
    console.log("Connected to the database");

    const server = http.createServer(app);
    const wss = new WebSocketServer({ noServer: true });

    server.on("upgrade", (request, socket, head) => {
      const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
      if (url.pathname !== "/ws") {
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (client) => wss.emit("connection", client, request));
    });

    wss.on("connection", async (socket: WebSocket & { matchId?: string; catchupPending?: boolean; buffer?: Array<{ type: "ball"; seq: number }> }, request) => {
      const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
      const matchId = url.searchParams.get("matchId");
      const rawSince = url.searchParams.get("since") ?? "0";
      const since = Number(rawSince);
      if (!matchId || !Number.isSafeInteger(since) || since < 0) {
        socket.close(1008, "Invalid matchId or since");
        return;
      }
      const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
      if (!match) {
        socket.close(1008, "Match not found");
        return;
      }

      socket.catchupPending = true;
      socket.buffer = [];
      subscribeMatchClient(matchId, socket);
      socket.on("close", () => unsubscribeMatchClient(socket));
      try {
        const missed = await getMatchCatchup(matchId, since);
        const caughtUp = new Set(missed.map((ball) => ball.seq));
        for (const ball of missed) {
          socket.send(JSON.stringify({ type: "ball", ...ball }));
        }
        socket.catchupPending = false;
        for (const ball of (socket.buffer ?? []).sort((a, b) => a.seq - b.seq)) {
          if (!caughtUp.has(ball.seq) && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(ball));
          }
        }
        socket.buffer = [];
      } catch {
        socket.close(1011, "Catch-up failed");
      }
    });

    server.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
      startSimulator();
    });
  } catch (error) {
    console.error("Failed to connect to the database:", error);
    process.exit(1);
  }
}

bootstrap();

process.once("SIGINT", () => {
  stopSimulator();
  prisma.$disconnect().finally(() => process.exit(0));
});

process.once("SIGTERM", () => {
  stopSimulator();
  prisma.$disconnect().finally(() => process.exit(0));
});
