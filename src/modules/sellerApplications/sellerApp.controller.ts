import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/apiResponse";
import { AppError } from "../../middlewares/errorHandler";
import { createSellerAppSchema } from "./sellerApp.validation";
import * as sellerAppService from "./sellerApp.service";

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