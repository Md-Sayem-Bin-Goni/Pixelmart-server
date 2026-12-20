import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/apiResponse";
import * as analyticsService from "./analytics.service";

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