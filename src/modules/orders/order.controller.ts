import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { AppError } from "../../middlewares/errorHandler.js";
import { createOrderSchema, confirmPaymentSchema } from "./order.validation.js";
import * as orderService from "./order.service.js";
import * as paymentService from "../payments/payment.service.js";
import { sendAssetDownload, wantsJsonDownload } from "../../utils/fileDownload.js";

export const createOrder = catchAsync(async (req: Request, res: Response) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || "Invalid order payload");
  }

  const data = await orderService.createOrder(
    {
      id: req.user!.id,
      name: req.user!.name,
      email: req.user!.email,
    },
    parsed.data
  );

  sendResponse({
    res,
    statusCode: 201,
    success: true,
    message: "Order created with server-verified pricing",
    data,
  });
});

export const myOrders = catchAsync(async (req: Request, res: Response) => {
  const result = await orderService.getMyOrdersPaginated(
    req.user!.id,
    req.query.page !== undefined ? Number(req.query.page) : undefined,
    req.query.limit !== undefined ? Number(req.query.limit) : undefined
  );
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Buyer orders fetched",
    data: result.items,
    meta: result.meta,
  });
});

export const getOrderById = catchAsync(async (req: Request, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const data = await orderService.getOrderById(id, {
    id: req.user!.id,
    role: req.user!.role,
  });
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Order fetched successfully",
    data,
  });
});

export const sellerSales = catchAsync(async (req: Request, res: Response) => {
  const data = await orderService.getSellerSales(req.user!.id);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Seller sales report fetched",
    data,
  });
});

export const downloadOrderItem = catchAsync(async (req: Request, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const rawParam = req.params.productId;
  const paramProductId = Array.isArray(rawParam) ? rawParam[0] : rawParam;
  const queryProductId =
    typeof req.query.productId === "string" && req.query.productId.trim()
      ? req.query.productId.trim()
      : undefined;

  const data = await orderService.getOrderDownloadLink(
    id,
    { id: req.user!.id, role: req.user!.role },
    paramProductId || queryProductId
  );

  if (wantsJsonDownload(req)) {
    sendResponse({
      res,
      statusCode: 200,
      success: true,
      message: "Download authorized",
      data,
    });
    return;
  }

  await sendAssetDownload(req, res, {
    orderId: data.orderId,
    productId: data.productId,
    productName: data.productName,
    fileType: data.fileType,
    fileSize: data.fileSize,
    storageKey: data.storageKey,
    remoteUrl: data.downloadUrl,
  });
});

export const confirmPayment = catchAsync(async (req: Request, res: Response) => {
  const parsed = confirmPaymentSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new AppError(
      400,
      parsed.error.issues[0]?.message ||
        "val_id is required to verify payment with SSLCommerz"
    );
  }

  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const valId = parsed.data.val_id ?? parsed.data.valId;
  const tranId =
    parsed.data.tran_id ??
    parsed.data.tranId ??
    parsed.data.paymentReference;

  const data = await paymentService.verifyAndConfirmOrderPayment(
    id,
    req.user!.id,
    { valId, tranId }
  );
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: data.alreadyPaid
      ? "Order payment was already confirmed"
      : "Payment verified with SSLCommerz and order marked as paid",
    data,
  });
});