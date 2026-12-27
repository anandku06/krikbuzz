import { Request, Response } from "express";
import { getMatchBalls, getMatches } from "./match.service";

export async function fetchMatches(req: Request, res: Response) {
  try {
    const matches = await getMatches();

    return res.status(200).json({ matches });
  } catch (error) {
    console.error("Error fetching matches:", error);

    return res.status(500).json({
      message: "An error occurred while fetching matches.",
    });
  }
}

export async function fetchMatchBalls(req: Request, res: Response) {
  try {
    const matchId = req.params.id as string;

    const rawSince = req.query.since ?? "0";
    if (typeof rawSince !== "string") {
      return res.status(400).json({
        message: "Invalid 'since' query parameter. It must be a string.",
      });
    }

    const since = Number(rawSince);
    if (!Number.isSafeInteger(since) || since < 0) {
      return res.status(400).json({
        message:
          "Invalid 'since' query parameter. It must be a non-negative integer.",
      });
    }

    const balls = await getMatchBalls(matchId, since);
    if (balls === null) {
      return res.status(404).json({
        message: `Match not found.`,
      });
    }

    return res.status(200).json({ balls });
  } catch (error) {
    console.error("Error fetching match balls:", error);

    return res.status(500).json({
      message: "An error occurred while fetching match balls.",
    });
  }
}
