import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { AppError } from "../../middlewares/errorHandler.js";
import { createSellerAppSchema, reviewSellerAppSchema } from "./sellerApp.validation.js";
import * as sellerAppService from "./sellerApp.service.js";

export const applyForSeller = catchAsync(async (req: Request, res: Response) => {
  const parsed = createSellerAppSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || "Invalid application data");
  }

  const data = await sellerAppService.createSellerApplication(req.user!, parsed.data);
  sendResponse({
    res,
    statusCode: 201,
    success: true,
    message: "Seller application submitted successfully",
    data,
  });
});

export const getMyApplication = catchAsync(async (req: Request, res: Response) => {
  const data = await sellerAppService.getMySellerApplication(req.user!.id);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Seller application status fetched",
    data,
  });
});


export const getAllApplications = catchAsync(async (req: Request, res: Response) => {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const data = await sellerAppService.getAllSellerApplications(status);

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Seller applications fetched successfully",
    data,
  });
});

export const reviewApplication = catchAsync(async (req: Request, res: Response) => {
  const parsed = reviewSellerAppSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || "Invalid review payload");
  }

  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const data = await sellerAppService.reviewSellerApplication(
    id,
    req.user!.id,
    parsed.data
  );

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message:
      parsed.data.status === "approved"
        ? "Application approved and user promoted to Seller"
        : "Application rejected",
    data,
  });
});