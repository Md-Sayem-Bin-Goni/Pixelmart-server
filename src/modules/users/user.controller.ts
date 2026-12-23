import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { AppError } from "../../middlewares/errorHandler.js";
import {changeRoleSchema,toggleBlockSchema,updateProfileSchema,} from "./user.validation.js";
import * as userService from "./user.service.js";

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

export const getAllUsers = catchAsync(async (req: Request, res: Response) => {
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const role = typeof req.query.role === "string" ? req.query.role : undefined;

  const result = await userService.getAllUsersForAdminPaginated({
    search,
    role,
    page: req.query.page !== undefined ? Number(req.query.page) : undefined,
    limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
  });
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Users retrieved successfully",
    data: result.items,
    meta: result.meta,
  });
});

export const updateUserRole = catchAsync(async (req: Request, res: Response) => {
  const parsed = changeRoleSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || "Invalid role");
  }

  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const data = await userService.changeUserRole(id, parsed.data.role);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "User role updated successfully",
    data,
  });
});

export const toggleUserBlock = catchAsync(async (req: Request, res: Response) => {
  const parsed = toggleBlockSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || "Invalid status");
  }

  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const data = await userService.setUserBlockStatus(id, parsed.data.isBlocked);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: parsed.data.isBlocked ? "User blocked successfully" : "User unblocked successfully",
    data,
  });
});