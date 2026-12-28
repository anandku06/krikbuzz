import { Router } from "express";
import { fetchMatchBalls, fetchMatches } from "./match.controller";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { createPrediction, fetchLeaderboard, fetchChat, createChat, askMatch } from "./match_features.controller";
import { stopSimulator, startSimulator } from "./simulator.service";
import type { Request, Response } from "express";

const router = Router();

router.get("/", fetchMatches);
router.get("/:id/balls", fetchMatchBalls);
router.post("/:id/predictions", authenticate, createPrediction);
router.get("/:id/leaderboard", fetchLeaderboard);
router.get("/:id/chat", fetchChat);
router.post("/:id/chat", authenticate, createChat);
router.post("/:id/ask", authenticate, askMatch);
router.post("/:id/simulate", authenticate, authorize, (req: Request, res: Response) => {
  const action = typeof req.body?.action === "string" ? req.body.action : "start";
  if (action === "stop") stopSimulator();
  else startSimulator();
  return res.status(200).json({ status: action === "stop" ? "stopped" : "running" });
});

export default router;
