import { NextFunction, Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../config/auth.js";
import { AppError } from "./errorHandler.js";
import { UserRole } from "../types/express.js";

export async function verifyAuth(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session || !session.user) {
      return next(new AppError(401, "Unauthorized: Please log in first"));
    }

    const user = session.user as typeof session.user & {
      role?: string;
      isBlocked?: boolean;
    };

    if (user.isBlocked) {
      return next(
        new AppError(403, "Forbidden: Your account has been blocked by Admin")
      );
    }

    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: (user.role as UserRole) ?? "buyer",
      isBlocked: Boolean(user.isBlocked),
      image: user.image ?? null,
    };

    next();
  } catch (error) {
    next(new AppError(401, "Invalid or expired session"));
  }
}