import { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";

export class AppError extends Error {
  statusCode: number;
  code?: string;

  constructor(statusCode: number, message: string, code?: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function notFoundHandler(req: Request, res: Response) {
  return res.status(404).json({
    success: false,
    message: `Route not found: ${req.originalUrl}`,
  });
}

export function errorHandler(
  err: Error & { statusCode?: number; status?: number; code?: string },
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  const statusCode = err.statusCode ?? err.status ?? 500;
  const isProd = env.nodeEnv === "production";
  const message =
    isProd && statusCode >= 500
      ? "Internal Server Error"
      : err.message || "Internal Server Error";

  return res.status(statusCode).json({
    success: false,
    message,
    ...(err.code && statusCode < 500 ? { code: err.code } : {}),
    ...(env.nodeEnv === "development" && err.stack
      ? { stack: err.stack }
      : {}),
  });
}