import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/apiResponse";
import { AppError } from "../../middlewares/errorHandler";
import { updateProfileSchema } from "./user.validation";
import * as userService from "./user.service";

export const getMe = catchAsync(async (req: Request, res: Response) => {
  const data = await userService.getMyProfile(req.user!.id);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Profile retrieved successfully",
    data,
  });
});

export const updateMe = catchAsync(async (req: Request, res: Response) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || "Invalid input");
  }

  const data = await userService.updateMyProfile(req.user!.id, parsed.data);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Profile updated successfully",
    data,
  });
});