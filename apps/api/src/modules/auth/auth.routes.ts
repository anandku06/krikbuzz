import { Router } from "express";
import {
  loginController,
  logoutController,
  refreshSessionController,
  signupController,
} from "./auth.controller";

const router = Router();

router.post("/signup", signupController);
router.post("/login", loginController);
router.post("/refresh", refreshSessionController);
router.post("/logout", logoutController);

export default router;
