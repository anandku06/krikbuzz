import bcrypt from "bcryptjs";
import jwt, { type Secret, type SignOptions } from "jsonwebtoken";

import { prisma } from "../../config/database";
import { env } from "../../config/env";
import {
  generateAccessToken,
  generateRefreshToken,
  getRefreshTokenExpiry,
  hashToken,
} from "./token.service";

const JWT_SECRET = env.JWT_SECRET as Secret;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is not defined in environment variables");
}

interface SignupData {
  name: string;
  email: string;
  password: string;
}
interface LoginData {
  email: string;
  password: string;
}

export async function signup(data: SignupData) {
  const existingUser = await prisma.user.findUnique({
    where: { email: data.email },
  });
  if (existingUser) {
    throw new Error("EMAIL_ALREADY_EXISTS");
  }

  const passwordHash = await bcrypt.hash(data.password, 12);

  const refreshToken = generateRefreshToken();

  const user = await prisma.$transaction(async (tx) => {
    const newUser = await tx.user.create({
      data: {
        name: data.name,
        email: data.email,
        password: passwordHash,
        role: "FAN",
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
    });

    await tx.refreshToken.create({
      data: {
        tokenHash: hashToken(refreshToken),
        userId: newUser.id,
        expiresAt: getRefreshTokenExpiry(),
      },
    });

    return newUser;
  });

  const accessToken = generateAccessToken({
    sub: user.id,
    role: user.role,
  });

  return { user, accessToken, refreshToken };
}

export async function login(data: LoginData) {
  const user = await prisma.user.findUnique({
    where: { email: data.email },
  });
  if (!user) {
    throw new Error("INVALID_CREDENTIALS");
  }

  const isValid = await bcrypt.compare(data.password, user.password);
  if (!isValid) {
    throw new Error("INVALID_CREDENTIALS");
  }

  const refreshToken = generateRefreshToken();

  const safeUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };

  const accessToken = generateAccessToken({
    sub: user.id,
    role: user.role,
  });

  await prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(refreshToken),
      userId: user.id,
      expiresAt: getRefreshTokenExpiry(),
    },
  });

  return {
    user: safeUser,
    accessToken,
    refreshToken,
  };
}

export async function refreshSession(token: string) {
  const tokenHash = hashToken(token);

  const storedToken = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  const now = new Date();

  if (!storedToken || storedToken.revokedAt || storedToken.expiresAt <= now) {
    return null;
  }

  const newRefreshToken = generateRefreshToken();

  const accessToken = generateAccessToken({
    sub: storedToken.user.id,
    role: storedToken.user.role,
  });

  const rotated = await prisma.$transaction(async (tx) => {
    const revokedToken = await tx.refreshToken.updateMany({
      where: {
        id: storedToken.id,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        revokedAt: now,
      },
    });

    if (revokedToken.count !== 1) {
      return false;
    }

    await tx.refreshToken.create({
      data: {
        tokenHash: hashToken(newRefreshToken),
        userId: storedToken.userId,
        expiresAt: getRefreshTokenExpiry(),
      },
    });

    return true;
  });

  if (!rotated) {
    return null;
  }

  return {
    user: {
      id: storedToken.user.id,
      name: storedToken.user.name,
      email: storedToken.user.email,
      role: storedToken.user.role,
    },
    accessToken,
    refreshToken: newRefreshToken,
  };
}

export async function logout(token?: string) {
  if (!token) {
    return;
  }

  const tokenHash = hashToken(token);

  await prisma.refreshToken.updateMany({
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}
