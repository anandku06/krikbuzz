import { PredictionBucket, PredictionStatus } from "@prisma/client";
import { prisma } from "../../config/database";

export function bucketToValue(bucket: PredictionBucket): number {
  if (bucket === PredictionBucket.ZERO_TO_FIVE) return 0;
  if (bucket === PredictionBucket.SIX_TO_TEN) return 1;
  return 2;
}

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return PredictionBucket.ZERO_TO_FIVE;
  if (runs <= 10) return PredictionBucket.SIX_TO_TEN;
  return PredictionBucket.ELEVEN_PLUS;
}

export async function submitPrediction(input: {
  userId: string;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
}) {
  const innings = await prisma.innings.findUnique({
    where: { matchId_inningsNumber: { matchId: input.matchId, inningsNumber: input.innings } },
  });
  if (!innings) throw new Error("INNINGS_NOT_FOUND");
  const currentOver = Math.floor(innings.legalBalls / 6) + 1;
  if (input.over <= Math.floor(innings.legalBalls / 6) || currentOver !== input.over) {
    throw new Error("PREDICTION_LOCKED");
  }

  try {
    return await prisma.prediction.create({
      data: {
        userId: input.userId,
        matchId: input.matchId,
        inningsId: innings.id,
        overNumber: input.over,
        bucket: input.bucket,
        status: PredictionStatus.OPEN,
      },
    });
  } catch (error: unknown) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      throw new Error("PREDICTION_EXISTS");
    }
    throw error;
  }
}

export async function evaluatePredictions(matchId: string) {
  const inningsList = await prisma.innings.findMany({ where: { matchId } });
  for (const innings of inningsList) {
    const completedOvers = Math.floor(innings.legalBalls / 6);
    const predictions = await prisma.prediction.findMany({
      where: { matchId, inningsId: innings.id, overNumber: { lte: completedOvers }, status: { not: PredictionStatus.SCORED } },
    });
    for (const prediction of predictions) {
      const balls = await prisma.ball.findMany({
        where: {
          inningsId: innings.id,
          overNumber: prediction.overNumber,
        },
      });
      const actualRuns = balls.reduce((sum, ball) => sum + ball.totalRuns, 0);
      const actualBucket = bucketForRuns(actualRuns);
      const distance = Math.abs(bucketToValue(actualBucket) - bucketToValue(prediction.bucket));
      const points = distance === 0 ? 10 : distance === 1 ? 3 : 0;
      await prisma.prediction.update({
        where: { id: prediction.id },
        data: { actualRuns, points, status: PredictionStatus.SCORED },
      });
    }
  }
}

export async function getLeaderboard(matchId: string) {
  const grouped = await prisma.prediction.groupBy({
    by: ["userId"],
    where: { matchId, status: PredictionStatus.SCORED },
    _sum: { points: true },
  });
  const users = await prisma.user.findMany({
    where: { id: { in: grouped.map((row) => row.userId) } },
    select: { id: true, name: true },
  });
  const userMap = new Map(users.map((user) => [user.id, user]));
  return grouped
    .map((row) => ({
      userId: row.userId,
      name: userMap.get(row.userId)?.name ?? "Unknown",
      points: row._sum.points ?? 0,
    }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
}
