import { Response } from "express";

type ApiResponseOptions<T> = {
  res: Response;
  statusCode: number;
  success: boolean;
  message: string;
  data?: T;
  meta?: Record<string, unknown>;
};

export function sendResponse<T>({
  res,
  statusCode,
  success,
  message,
  data,
  meta,
}: ApiResponseOptions<T>) {
  return res.status(statusCode).json({
    success,
    message,
    ...(data !== undefined ? { data } : {}),
    ...(meta !== undefined ? { meta } : {}),
  });
}