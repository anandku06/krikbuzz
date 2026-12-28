import { ExtrasType } from "@prisma/client";
import { prisma } from "../../config/database";
import { recordDelivery } from "./delivery.service";
import { broadcastBall, broadcastCommentary } from "./websocket.service";
import { evaluatePredictions } from "./prediction.service";
import { generateBallCommentary } from "../ai/ai.service";

const MATCH_ID = "demo";
const INTERVAL_MS = 3000;
const MAX_OVERS = 20;
const MAX_LEGAL_BALLS = MAX_OVERS * 6;

let isRunning = false;

function generateDelivery() {
  const roll = Math.random();

  // 3% chance of wide, 2% chance of no-ball
  if (roll < 0.03) {
    return {
      batterRuns: 0,
      extraRuns: 1,
      extrasType: ExtrasType.WIDE,
      isWicket: false,
      wicketType: null,
    };
  }

  if (roll < 0.05) {
    return {
      batterRuns: 0,
      extraRuns: 1,
      extrasType: ExtrasType.NO_BALL,
      isWicket: false,
      wicketType: null,
    };
  }

  // Normal delivery
  const outcomes = [0, 0, 0, 1, 1, 1, 2, 2, 3, 4, 4, 6];
  let batterRuns = outcomes[Math.floor(Math.random() * outcomes.length)];

  // 4% chance of wicket
  const isWicket = Math.random() < 0.04;
  if (isWicket) {
    batterRuns = 0;
  }

  return {
    batterRuns,
    extraRuns: 0,
    extrasType: ExtrasType.NONE,
    isWicket,
    wicketType: isWicket ? "BOWLED" : null,
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function runSimulator() {
  while (isRunning) {
    try {
      const innings = await prisma.innings.findFirst({
        where: {
          matchId: MATCH_ID,
          isCompleted: false,
        },
        orderBy: {
          inningsNumber: "desc",
        },
      });
      if (!innings) {
        console.log("No active innings found. Stopping simulator.");
        await sleep(INTERVAL_MS);
        continue;
      }

      if (innings.legalBalls >= MAX_LEGAL_BALLS) {
        isRunning = false;
        console.log(`Reached ${MAX_OVERS} overs. Stopping simulator.`);
        break;
      }

      const delivery = generateDelivery();

      const result = await recordDelivery({
        matchId: MATCH_ID,
        inningsId: innings.id,
        ...delivery,
      });

      console.log(
        `Ball #${result.ball.seq} | ${result.innings.totalRuns}/${result.innings.wickets} | Overs: ${result.scoreboard.overs}`,
      );
      broadcastBall(MATCH_ID, result.ball);
      void evaluatePredictions(MATCH_ID).catch((error) => console.error("Prediction evaluation failed:", error));
      void generateBallCommentary(result.ball).then(async (commentary) => {
        const updated = await prisma.ball.update({
          where: { id: result.ball.id },
          data: { commentary },
        });
        broadcastCommentary(MATCH_ID, updated);
      }).catch((error) => console.error("Commentary generation failed:", error));

      if (result.innings.legalBalls >= MAX_LEGAL_BALLS) {
        isRunning = false;
        console.log(`Reached ${MAX_OVERS} overs. Stopping simulator.`);
      }
    } catch (error) {
      console.error("Error recording delivery:", error);
    }

    await sleep(INTERVAL_MS);
  }
}

export function startSimulator() {
  if (isRunning) {
    console.log("Simulator is already running.");
    return;
  }

  isRunning = true;
  console.log("Starting match simulator...");

  void runSimulator();
}

export function stopSimulator() {
  isRunning = false;
  console.log("Stopping match simulator...");
}
