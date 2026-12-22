import { Request, Response, NextFunction } from "express";

import jwt, { type Secret } from "jsonwebtoken";
import { env } from "../config/env";

export function authenticate(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Authentication token is missing or invalid",
    });
  }

  const token = authHeader.split(" ")[1];
  if (!token) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }

  try {
    const payload = jwt.verify(
      token,
      env.JWT_SECRET as Secret,
    ) as jwt.JwtPayload;

    if (typeof payload.sub !== "string") {
      return res.status(401).json({
        message: "Invalid token payload",
      });
    }

    res.locals.auth = {
      id: payload.sub,
      role: payload.role,
    };

    next();
  } catch (error) {
    return res.status(401).json({
      message: "Invalid or expired token",
    });
  }
}
