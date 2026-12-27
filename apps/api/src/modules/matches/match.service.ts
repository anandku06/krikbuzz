import { prisma } from "../../config/database";

export async function getMatches() {
  const matches = await prisma.match.findMany({
    orderBy: {
      createdAt: "desc",
    },
    include: {
      innings: {
        orderBy: {
          inningsNumber: "desc",
        },
      },
    },
  });

  return matches.map((match) => ({
    ...match,
    innings: match.innings.map((innings) => ({
      ...innings,
      overs: `${Math.floor(innings.legalBalls / 6)}.${innings.legalBalls % 6}`,
      runRate:
        innings.legalBalls === 0
          ? 0
          : Number((innings.totalRuns / (innings.legalBalls / 6)).toFixed(2)),
    })),
  }));
}

export async function getMatchBalls(matchId: string, since: number) {
  const match = await prisma.match.findUnique({
    where: {
      id: matchId,
    },
    select: {
      id: true,
    },
  });
  if (!match) {
    return null;
  }

  const balls = await prisma.ball.findMany({
    where: {
      matchId: matchId,
      seq: {
        gt: since,
      },
    },
    orderBy: {
      seq: "asc",
    },
  });

  return balls;
}
