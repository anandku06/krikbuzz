import express from "express";
import cors from "cors";
import helmet from "helmet";

import authRoutes from "./modules/auth/auth.routes";
import { env } from "./config/env";

const app = express();

app.use(helmet());

app.use(
  cors({
    origin: env.CLIENT_URL,
  }),
);

app.use(express.json());

app.use("/api/health", (req, res) => {
  return res.status(200).json({ message: "API is healthy" });
});

app.use("/api/auth", authRoutes);

export default app;
