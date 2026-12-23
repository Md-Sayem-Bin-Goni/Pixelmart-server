import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/apiResponse.js";
import * as analyticsService from "./analytics.service.js";

export const adminSummary = catchAsync(async (_req: Request, res: Response) => {
  const data = await analyticsService.getAdminAnalyticsSummary();
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Admin analytics summary fetched",
    data,
  });
});