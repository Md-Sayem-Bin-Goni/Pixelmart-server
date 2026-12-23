import { NextFunction, Request, Response } from "express";
import { AppError } from "./errorHandler.js";
import { UserRole } from "../types/express.js";

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, "Unauthorized: Authentication required"));
    }

    if (req.user.isBlocked) {
      return next(
        new AppError(403, "Forbidden: Your account is blocked")
      );
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          403,
          `Forbidden: Requires role [${allowedRoles.join(", ")}]`
        )
      );
    }

    next();
  };
}

export const verifyAdmin = requireRole("admin");
export const verifySeller = requireRole("seller");
export const verifyBuyer = requireRole("buyer");

export function verifyBuyerPurchase(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  if (!req.user) {
    return next(new AppError(401, "Unauthorized: Authentication required"));
  }

  if (req.user.isBlocked) {
    return next(new AppError(403, "Forbidden: Your account is blocked"));
  }

  if (req.user.role !== "buyer") {
    return next(
      new AppError(
        403,
        "Forbidden: Only buyer accounts can purchase products. Seller and admin accounts cannot place orders or initiate payments."
      )
    );
  }

  next();
}