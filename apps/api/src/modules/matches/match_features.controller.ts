import { PredictionBucket } from "@prisma/client";
import type { Request, Response } from "express";
import { prisma } from "../../config/database";
import { submitPrediction, getLeaderboard } from "./prediction.service";
import { bucketToString } from "./match_features.service";
import { moderateChat, answerMatchQuestion } from "../ai/ai.service";
import { broadcastChat } from "./websocket.service";

const chatWindows = new Map<string, number[]>();
function getMatchId(req: Request): string {
  return typeof req.params.id === "string" ? req.params.id : "";
}

export async function createPrediction(req: Request, res: Response) {
  const matchId = getMatchId(req);
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) return res.status(404).json({ message: "Match not found" });
  const { innings, over, bucket } = req.body as { innings?: unknown; over?: unknown; bucket?: unknown };
  if (!Number.isInteger(innings) || !Number.isInteger(over) || typeof bucket !== "string") {
    return res.status(400).json({ message: "Invalid prediction" });
  }
  const bucketMap: Record<string, PredictionBucket> = {
    "0-5": PredictionBucket.ZERO_TO_FIVE,
    "6-10": PredictionBucket.SIX_TO_TEN,
    "11+": PredictionBucket.ELEVEN_PLUS,
  };
  if (!bucketMap[bucket]) return res.status(400).json({ message: "Invalid prediction bucket" });
  if ((over as number) < 1 || (innings as number) < 1) {
    return res.status(400).json({ message: "Invalid prediction" });
  }
  try {
    const prediction = await submitPrediction({
      userId: res.locals.auth.id,
      matchId,
      innings: innings as number,
      over: over as number,
      bucket: bucketMap[bucket],
    });
    return res.status(201).json({
      id: prediction.id,
      innings: innings,
      over: over,
      bucket,
      status: bucketToString(prediction.bucket) ? "OPEN" : "OPEN",
    });
  } catch (error) {
    if (error instanceof Error && error.message === "PREDICTION_LOCKED") {
      return res.status(409).json({ message: "Prediction is locked" });
    }
    if (error instanceof Error && error.message === "PREDICTION_EXISTS") {
      return res.status(409).json({ message: "Prediction already exists" });
    }
    if (error instanceof Error && error.message === "INNINGS_NOT_FOUND") {
      return res.status(404).json({ message: "Innings not found" });
    }
    return res.status(500).json({ message: "Unable to submit prediction" });
  }
}

export async function fetchLeaderboard(req: Request, res: Response) {
  const matchId = getMatchId(req);
  if (!await prisma.match.findUnique({ where: { id: matchId } })) {
    return res.status(404).json({ message: "Match not found" });
  }
  return res.status(200).json({ leaderboard: await getLeaderboard(matchId) });
}

export async function fetchChat(req: Request, res: Response) {
  const matchId = getMatchId(req);
  if (!await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } })) {
    return res.status(404).json({ message: "Match not found" });
  }
  const messages = await prisma.chatMessage.findMany({
    where: { matchId },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { id: true, name: true } } },
  });
  return res.status(200).json({ messages });
}

export async function createChat(req: Request, res: Response) {
  const matchId = getMatchId(req);
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) return res.status(404).json({ message: "Match not found" });
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (text.length < 1 || text.length > 500) return res.status(400).json({ message: "Invalid chat message" });

  const key = `${res.locals.auth.id}:${matchId}`;
  const now = Date.now();
  const timestamps = (chatWindows.get(key) ?? []).filter((time) => now - time < 10_000);
  if (timestamps.length >= 5) return res.status(429).json({ message: "Too many messages" });

  const safe = await moderateChat(text);
  if (!safe) return res.status(422).json({ message: "Message rejected by moderation" });

  timestamps.push(now);
  chatWindows.set(key, timestamps);
  const message = await prisma.chatMessage.create({
    data: { userId: res.locals.auth.id, matchId, text },
    include: { user: { select: { id: true, name: true } } },
  });
  broadcastChat(matchId, message);
  return res.status(201).json({ message });
}

export async function askMatch(req: Request, res: Response) {
  const matchId = getMatchId(req);
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: { innings: { orderBy: { inningsNumber: "asc" } } },
  });
  if (!match) return res.status(404).json({ message: "Match not found" });
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  if (!question) return res.status(400).json({ message: "Question is required" });

  const innings = match.innings[0];
  const balls = await prisma.ball.findMany({
    where: { matchId },
    orderBy: { seq: "asc" },
  });
  const fours = balls.filter((ball) => ball.batterRuns === 4).length;
  const sixes = balls.filter((ball) => ball.batterRuns === 6).length;
  const context = JSON.stringify({
    team1: match.team1,
    team2: match.team2,
    status: match.status,
    runs: innings?.totalRuns ?? 0,
    wickets: innings?.wickets ?? 0,
    legalBalls: innings?.legalBalls ?? 0,
    fours,
    sixes,
    recentOverBalls: balls.filter((ball) => ball.overNumber === (innings?.legalBalls ? Math.floor(innings.legalBalls / 6) + 1 : 1)).map((ball) => ball.totalRuns),
  });
  const answer = await answerMatchQuestion(question, context);
  return res.status(200).json({ answer });
}
