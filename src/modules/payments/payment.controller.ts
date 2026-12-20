import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/apiResponse";
import { AppError } from "../../middlewares/errorHandler";
import { PaymentGateway } from "../orders/order.model";
import * as paymentService from "./payment.service";

export const initPayment = catchAsync(async (req: Request, res: Response) => {
  const orderId = typeof req.body?.orderId === "string" ? req.body.orderId : "";
  const rawGateway =
    typeof req.body?.gateway === "string" ? req.body.gateway : "demo";

  if (!orderId) {
    throw new AppError(400, "orderId is required");
  }

  const allowed: PaymentGateway[] = ["stripe", "sslcommerz", "demo"];
  const gateway: PaymentGateway = allowed.includes(rawGateway as PaymentGateway)
    ? (rawGateway as PaymentGateway)
    : "demo";

  const data = await paymentService.initializePayment(
    orderId,
    req.user!.id,
    gateway
  );

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Payment initialized",
    data,
  });
});