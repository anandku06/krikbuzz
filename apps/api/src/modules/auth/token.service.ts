import jwt, { type SignOptions } from "jsonwebtoken";
import { randomBytes, createHash } from "crypto";
import { env } from "../../config/env";

interface TokenPayload {
  sub: string;
  role: "FAN" | "ADMIN";
}

const ACCESS_TOKEN_EXPIRY = "15m";
const REFRESH_TOKEN_EXPIRY_DAYS = 7;

export function generateAccessToken(user: TokenPayload): string {
  const options: SignOptions = {
    expiresIn: ACCESS_TOKEN_EXPIRY,
  };

  return jwt.sign({ role: user.role }, env.JWT_SECRET, {
    ...options,
    subject: user.sub,
  });
}

export function generateRefreshToken(): string {
  return randomBytes(64).toString("hex");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function getRefreshTokenExpiry(): Date {
  const expiryDate = new Date();
  expiryDate.setDate(expiryDate.getDate() + REFRESH_TOKEN_EXPIRY_DAYS); // Set expiry to 7 days from now
  return expiryDate;
}
