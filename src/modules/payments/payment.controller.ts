import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/apiResponse";
import { AppError } from "../../middlewares/errorHandler";
import { PaymentGateway } from "../orders/order.model";
import * as paymentService from "./payment.service";

function extractCallbackParams(req: Request) {
  const source = {
    ...(req.query as Record<string, unknown>),
    ...(typeof req.body === "object" && req.body !== null
      ? (req.body as Record<string, unknown>)
      : {}),
  };

  const getString = (key: string) =>
    typeof source[key] === "string" && source[key].trim()
      ? (source[key] as string).trim()
      : undefined;

  return {
    orderId: getString("value_a") ?? getString("orderId"),
    tranId: getString("tran_id"),
    valId: getString("val_id"),
    status: getString("status"),
  };
}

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

  const host = req.get("host");
  const requestOrigin = host ? `${req.protocol}://${host}` : undefined;

  const data = await paymentService.initializePayment(
    orderId,
    req.user!.id,
    gateway,
    requestOrigin
  );

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Payment initialized",
    data,
  });
});

export const sslcommerzSuccess = catchAsync(async (req: Request, res: Response) => {
  const params = extractCallbackParams(req);
  try {
    const result = await paymentService.processSslcommerzSuccess(params);
    const redirectUrl = paymentService.buildFrontendPaymentRedirect(
      result.validated ? "success" : "failed",
      { orderId: result.orderId, tranId: result.tranId }
    );
    return res.redirect(303, redirectUrl);
  } catch (error) {
    console.error("[SSLCommerz success callback error]:", error);
    const redirectUrl = paymentService.buildFrontendPaymentRedirect("failed", {
      orderId: params.orderId,
      tranId: params.tranId,
    });
    return res.redirect(303, redirectUrl);
  }
});

export const sslcommerzFail = catchAsync(async (req: Request, res: Response) => {
  const params = extractCallbackParams(req);
  const result = await paymentService.markOrderPaymentFailed(
    params.orderId,
    params.tranId
  );
  const redirectUrl = paymentService.buildFrontendPaymentRedirect("failed", {
    orderId: result.orderId,
    tranId: result.tranId,
  });
  return res.redirect(303, redirectUrl);
});

export const sslcommerzCancel = catchAsync(async (req: Request, res: Response) => {
  const params = extractCallbackParams(req);
  const redirectUrl = paymentService.buildFrontendPaymentRedirect("cancelled", {
    orderId: params.orderId,
    tranId: params.tranId,
  });
  return res.redirect(303, redirectUrl);
});

export const sslcommerzIpn = catchAsync(async (req: Request, res: Response) => {
  const params = extractCallbackParams(req);
  const result = await paymentService.processSslcommerzSuccess(params);

  sendResponse({
    res,
    statusCode: result.validated ? 200 : 400,
    success: result.validated,
    message: result.validated
      ? "SSLCommerz IPN validated and order marked paid"
      : "SSLCommerz IPN validation failed",
    data: result,
  });
});