import { Request, Response } from "express";
import { loginSchema, signUpSchema } from "./auth.validation";
import { login, signup } from "./auth.service";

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

    return res.status(201).json({
      message: "User created successfully",
      data: result,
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

    return res.status(200).json({
      message: "Login successful",
      data: result,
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
