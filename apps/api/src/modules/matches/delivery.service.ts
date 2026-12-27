import { ExtrasType } from "@prisma/client";
import { prisma } from "../../config/database";
import { calculateDelivery } from "./scoring.engine";

interface RecordDeliveryInput {
  matchId: string;
  inningsId: string;
  batterRuns: number;
  extraRuns: number;
  extrasType: ExtrasType;
  isWicket: boolean;
  wicketType?: string | null;
}

export async function recordDelivery(input: RecordDeliveryInput) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Match" WHERE "id" = ${input.matchId} FOR UPDATE`;

    const innings = await tx.innings.findUnique({
      where: {
        id: input.inningsId,
      },
    });
    if (!innings || innings.matchId !== input.matchId) {
      throw new Error("INNINGS_NOT_FOUND");
    }

    if (innings.isCompleted) {
      throw new Error("INNINGS_ALREADY_COMPLETED");
    }

    const result = calculateDelivery(
      {
        totalRuns: innings.totalRuns,
        wickets: innings.wickets,
        legalBalls: innings.legalBalls,
      },
      {
        batterRuns: input.batterRuns,
        extraRuns: input.extraRuns,
        extrasType: input.extrasType,
        isWicket: input.isWicket,
      },
    );

    const lastBall = await tx.ball.findFirst({
      where: {
        matchId: input.matchId,
      },
      orderBy: {
        seq: "desc",
      },
      select: {
        seq: true,
      },
    });

    const seq = (lastBall?.seq ?? 0) + 1;

    const overNum = Math.floor(innings.legalBalls / 6) + 1;

    const deliveriesInOver = await tx.ball.count({
      where: {
        inningsId: input.inningsId,
        overNumber: overNum,
      },
    });

    const deliveryNumber = deliveriesInOver + 1;

    const ball = await tx.ball.create({
      data: {
        matchId: input.matchId,
        inningsId: input.inningsId,
        seq,
        overNumber: overNum,
        deliveryNumber,
        batterRuns: input.batterRuns,
        extraRuns: input.extraRuns,
        totalRuns: result.totalRuns,
        extrasType: input.extrasType,
        isLegal: result.isLegal,
        isWicket: input.isWicket,
        wicketType: input.wicketType ?? null,
      },
    });

    const updatedInnings = await tx.innings.update({
      where: {
        id: input.inningsId,
      },
      data: {
        totalRuns: result.nextInnings.totalRuns,
        wickets: result.nextInnings.wickets,
        legalBalls: result.nextInnings.legalBalls,
      },
    });

    return {
      ball,
      innings: updatedInnings,
      scoreboard: {
        overs: result.overs,
        runRate: result.runRate,
      },
    };
  });
}
