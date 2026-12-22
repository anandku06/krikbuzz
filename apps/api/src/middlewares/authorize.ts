import { NextFunction, Response } from "express";

export function authorize(req: any, res: Response, next: NextFunction) {
  if (res.locals.auth?.role !== "ADMIN") {
    return res.status(403).json({
      message: "Admin access required",
    });
  }

  next();
}
