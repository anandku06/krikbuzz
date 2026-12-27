import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const match = await prisma.match.upsert({
    where: {
      id: "demo",
    },
    update: {},
    create: {
      id: "demo",
      team1: "India",
      team2: "Pakistan",
      status: "LIVE",
    },
  });

  const innings = await prisma.innings.upsert({
    where: {
      matchId_inningsNumber: {
        matchId: "demo",
        inningsNumber: 1,
      },
    },
    update: {},
    create: {
      matchId: "demo",
      inningsNumber: 1,
      battingTeam: "India",
      totalRuns: 0,
      wickets: 0,
      legalBalls: 0,
      isCompleted: false,
    },
  });

  console.log("Demo match initialized!");
  console.log({ match, innings });
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });
