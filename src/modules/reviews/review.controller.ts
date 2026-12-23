import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { AppError } from "../../middlewares/errorHandler.js";
import {
  adminDeleteReviewSchema,
  createReviewSchema,
  updateReviewSchema,
} from "./review.validation.js";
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

export const getMyReviews = catchAsync(async (req: Request, res: Response) => {
  const data = await reviewService.listMyReviews(req.user!.id);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Buyer reviews fetched successfully",
    data,
  });
});

export const getSellerReviews = catchAsync(async (req: Request, res: Response) => {
  const productId =
    typeof req.query.productId === "string" && req.query.productId.trim()
      ? req.query.productId.trim()
      : undefined;

  let rating: number | undefined;
  if (req.query.rating !== undefined && req.query.rating !== "") {
    const parsedRating = Number(req.query.rating);
    if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
      throw new AppError(400, "Rating filter must be an integer between 1 and 5");
    }
    rating = parsedRating;
  }

  const data = await reviewService.listSellerReviews(req.user!.id, {
    productId,
    rating,
  });

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Seller product reviews fetched successfully",
    data,
  });
});

export const getAdminReviews = catchAsync(async (_req: Request, res: Response) => {
  const data = await reviewService.listAllReviewsForAdmin();
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "All reviews fetched for admin",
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

export const updateReview = catchAsync(async (req: Request, res: Response) => {
  const parsed = updateReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || "Invalid review update payload");
  }

  const reviewId = Array.isArray(req.params.reviewId)
    ? req.params.reviewId[0]
    : req.params.reviewId;

  const data = await reviewService.updateReviewById(
    reviewId,
    { id: req.user!.id, role: req.user!.role },
    parsed.data
  );

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Review updated and product rating recalculated",
    data,
  });
});

export const deleteReview = catchAsync(async (req: Request, res: Response) => {
  const reviewId = Array.isArray(req.params.reviewId)
    ? req.params.reviewId[0]
    : req.params.reviewId;

  let moderationReason: string | undefined;
  if (req.user!.role === "admin") {
    const parsed = adminDeleteReviewSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new AppError(
        400,
        parsed.error.issues[0]?.message || "Admin deletion requires a reason or moderationReason"
      );
    }
    moderationReason = parsed.data.moderationReason || parsed.data.reason;
  }

  const data = await reviewService.deleteReviewById(
    reviewId,
    { id: req.user!.id, role: req.user!.role },
    moderationReason
  );

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Review deleted and product rating recalculated",
    data,
  });
});
