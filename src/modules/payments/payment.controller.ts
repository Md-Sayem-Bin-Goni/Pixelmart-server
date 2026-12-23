import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/apiResponse.js";
import * as paymentService from "./payment.service.js";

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
    checkoutSource: getString("value_b"),
  };
}

export const initPayment = catchAsync(async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const host = req.get("host");
  const requestOrigin = host ? `${req.protocol}://${host}` : undefined;

  const data = await paymentService.initializePayment(
    {
      id: req.user!.id,
      name: req.user!.name || "PixelMart Buyer",
      email: req.user!.email || "buyer@pixelmart.local",
    },
    {
      orderId: typeof body.orderId === "string" ? body.orderId.trim() : undefined,
      productId:
        typeof body.productId === "string" ? body.productId.trim() : undefined,
      quantity:
        typeof body.quantity === "number" ? body.quantity : undefined,
      items: Array.isArray(body.items)
        ? (body.items as Array<{ productId: string; quantity?: number }>)
        : undefined,
      currency: body.currency === "USD" || body.currency === "BDT" ? body.currency : undefined,
      isCartCheckout: body.isCartCheckout === true,
      requestOrigin,
    }
  );

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "SSLCommerz payment initialized",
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
  const result = await paymentService.markOrderPaymentStatus(
    params.orderId,
    params.tranId,
    "failed"
  );
  const redirectUrl = paymentService.buildFrontendPaymentRedirect("failed", {
    orderId: result.orderId,
    tranId: result.tranId,
  });
  return res.redirect(303, redirectUrl);
});

export const sslcommerzCancel = catchAsync(async (req: Request, res: Response) => {
  const params = extractCallbackParams(req);
  const result = await paymentService.markOrderPaymentStatus(
    params.orderId,
    params.tranId,
    "cancelled"
  );
  const redirectUrl = paymentService.buildFrontendPaymentRedirect("cancelled", {
    orderId: result.orderId,
    tranId: result.tranId,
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
