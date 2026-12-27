import { Request, Response } from "express";
import { loginSchema, signUpSchema } from "./auth.validation";
import { login, logout, refreshSession, signup } from "./auth.service";
import { env } from "../../config/env";

export async function signupController(req: Request, res: Response) {
  const parsed = signUpSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid request body",
      errors: parsed.error,
    });
  }

  try {
    const result = await signup(parsed.data);

    res.cookie("refresh_token", result.refreshToken, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/auth",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });
    return res.status(201).json({
      token: result.accessToken,
      user: result.user,
    });
  } catch (error: any) {
    if (error.message === "EMAIL_ALREADY_EXISTS") {
      return res.status(409).json({
        message: "Email already exists",
      });
    }

    if (error.code === "P2002") {
      return res.status(409).json({
        message: "Email already exists",
      });
    }

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function loginController(req: Request, res: Response) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid request body",
      errors: parsed.error,
    });
  }

  try {
    const result = await login(parsed.data);

    res.cookie("refresh_token", result.refreshToken, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/auth",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    return res.status(200).json({
      token: result.accessToken,
      user: result.user,
    });
  } catch (error: any) {
    if (error.message === "INVALID_CREDENTIALS") {
      return res.status(401).json({
        message: "Invalid credentials",
      });
    }

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function refreshSessionController(
  req: Request,
  res: Response,
  next: Function,
) {
  try {
    const refreshToken = req.cookies.refresh_token;
    if (!refreshToken) {
      return res.status(401).json({
        message: "No refresh token found",
      });
    }

    const result = await refreshSession(refreshToken);

    if (!result) {
      res.clearCookie("refresh_token", {
        httpOnly: true,
        secure: env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/api/auth",
      });

      return res.status(401).json({
        message: "Invalid refresh token",
      });
    }

    res.cookie("refresh_token", result.refreshToken, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/auth",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    return res.status(200).json({
      user: result.user,
      accessToken: result.accessToken,
    });
  } catch (error: any) {
    next(error);
  }
}

export async function logoutController(req: Request, res: Response) {
  try {
    await logout(req.cookies?.refresh_token);

    res.clearCookie("refresh_token", {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/auth",
    });

    return res.status(200).json({
      message: "Logout successful",
    });
  } catch (error: any) {
    console.error("Error during logout:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}
