import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { AppError } from "../../middlewares/errorHandler.js";
import { createReviewSchema } from "./review.validation.js";
import * as reviewService from "./review.service.js";

export const getReviews = catchAsync(async (req: Request, res: Response) => {
  const productId = Array.isArray(req.params.productId)
    ? req.params.productId[0]
    : req.params.productId;
  const data = await reviewService.listProductReviews(productId);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Reviews fetched successfully",
    data,
  });
});

export const createOrUpdateReview = catchAsync(async (req: Request, res: Response) => {
  const parsed = createReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || "Invalid review input");
  }

  const productId = Array.isArray(req.params.productId)
    ? req.params.productId[0]
    : req.params.productId;

  const data = await reviewService.upsertVerifiedReview(
    productId,
    { id: req.user!.id, name: req.user!.name },
    parsed.data
  );

  sendResponse({
    res,
    statusCode: 201,
    success: true,
    message: "Review saved and product rating updated",
    data,
  });
});