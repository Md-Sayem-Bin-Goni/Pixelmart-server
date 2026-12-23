import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db.js";
import { env } from "../../config/env.js";
import { AppError } from "../../middlewares/errorHandler.js";
import { OrderDoc } from "../orders/order.model.js";
import { confirmOrderPayment, createOrder } from "../orders/order.service.js";

interface SslcommerzInitResponse {
  status?: string;
  failedreason?: string;
  GatewayPageURL?: string;
  sessionkey?: string;
}

interface SslcommerzValidationResponse {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string;
  currency?: string;
  value_a?: string;
}

export interface InitializeSslcommerzInput {
  orderId?: string;
  productId?: string;
  quantity?: number;
  items?: Array<{ productId: string; quantity?: number }>;
  currency?: "USD" | "BDT";
  isCartCheckout?: boolean;
  requestOrigin?: string;
}

function getSslcommerzConfig() {
  const storeId = process.env.SSLCOMMERZ_STORE_ID?.trim() || env.sslcommerzStoreId;
  const storePassword =
    process.env.SSLCOMMERZ_STORE_PASSWORD?.trim() || env.sslcommerzStorePassword;
  const isLiveRaw = process.env.SSLCOMMERZ_IS_LIVE;
  const isLive =
    typeof isLiveRaw === "string"
      ? isLiveRaw.trim().toLowerCase() === "true"
      : env.sslcommerzIsLive;
  const baseUrl = isLive
    ? "https://securepay.sslcommerz.com"
    : "https://sandbox.sslcommerz.com";

  return { storeId, storePassword, isLive, baseUrl };
}

function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/, "");
}

export function buildFrontendPaymentRedirect(
  outcome: "success" | "failed" | "cancelled",
  params: { orderId?: string; tranId?: string }
): string {
  const target = new URL(`/payment/${outcome}`, `${normalizeBaseUrl(env.frontendUrl)}/`);
  if (params.orderId) target.searchParams.set("orderId", params.orderId);
  if (params.tranId) target.searchParams.set("tran_id", params.tranId);
  return target.toString();
}

export async function initializePayment(
  buyer: { id: string; name: string; email: string },
  input: InitializeSslcommerzInput
) {
  const ssl = getSslcommerzConfig();
  if (!ssl.storeId || !ssl.storePassword) {
    throw new AppError(
      400,
      "SSLCommerz is not configured. Please set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD."
    );
  }

  const db = await connectDB();
  const ordersCol = db.collection<OrderDoc>("orders");

  let order: OrderDoc | null = null;

  if (input.orderId) {
    if (!ObjectId.isValid(input.orderId)) {
      throw new AppError(400, "Invalid Order ID");
    }
    order = await ordersCol.findOne({ _id: new ObjectId(input.orderId) });
    if (!order) throw new AppError(404, "Order not found");
    if (order.buyerId !== buyer.id) {
      throw new AppError(403, "Forbidden: You can only pay for your own order");
    }
    if (order.paymentStatus === "paid") {
      throw new AppError(400, "Order is already paid");
    }
  } else {
    const orderItems =
      Array.isArray(input.items) && input.items.length > 0
        ? input.items.map((item) => ({
            productId: item.productId,
            quantity: Math.max(1, Math.min(20, Number(item.quantity ?? 1) || 1)),
          }))
        : input.productId
          ? [
              {
                productId: input.productId,
                quantity: Math.max(1, Math.min(20, Number(input.quantity ?? 1) || 1)),
              },
            ]
          : [];

    if (orderItems.length === 0) {
      throw new AppError(400, "Either orderId, productId, or items is required");
    }

    order = await createOrder(buyer, {
      items: orderItems,
      currency: input.currency ?? "BDT",
      paymentGateway: "sslcommerz",
    });
  }

  const sessionRef = `SSLCOMMERZ_${order.orderNumber}_${Date.now()}`;

  await ordersCol.updateOne(
    { _id: order._id },
    {
      $set: {
        paymentGateway: "sslcommerz",
        paymentReference: sessionRef,
        paymentStatus: "pending",
        updatedAt: new Date(),
      },
    }
  );

  const serverBaseUrl = normalizeBaseUrl(
    process.env.BETTER_AUTH_URL?.trim() || input.requestOrigin || env.betterAuthUrl
  );
  const productNames = order.items
    .map((item) => item.productName)
    .join(", ")
    .slice(0, 250);

  const formData = new URLSearchParams({
    store_id: ssl.storeId,
    store_passwd: ssl.storePassword,
    total_amount: String(order.subtotal.toFixed(2)),
    currency: order.currency || "BDT",
    tran_id: sessionRef,
    success_url: `${serverBaseUrl}/api/payments/sslcommerz/success`,
    fail_url: `${serverBaseUrl}/api/payments/sslcommerz/fail`,
    cancel_url: `${serverBaseUrl}/api/payments/sslcommerz/cancel`,
    ipn_url: `${serverBaseUrl}/api/payments/sslcommerz/ipn`,
    shipping_method: "NO",
    product_name: productNames || `Order ${order.orderNumber}`,
    product_category: "Digital Products",
    product_profile: "non-physical-goods",
    cus_name: order.buyerName || buyer.name || "PixelMart Buyer",
    cus_email: order.buyerEmail || buyer.email || "buyer@pixelmart.local",
    cus_add1: "Online",
    cus_city: "Dhaka",
    cus_country: "Bangladesh",
    cus_phone: "01700000000",
    value_a: order._id!.toString(),
    value_b: input.isCartCheckout ? "cart" : "direct",
  });

  let initResponse: Response;
  try {
    initResponse = await fetch(`${ssl.baseUrl}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formData.toString(),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    throw new AppError(
      502,
      `Failed to connect to SSLCommerz ${ssl.isLive ? "live" : "sandbox"} API: ${
        error instanceof Error ? error.message : "Network error"
      }`
    );
  }

  if (!initResponse.ok) {
    throw new AppError(
      502,
      `SSLCommerz session initialization failed with HTTP ${initResponse.status}`
    );
  }

  const payload = (await initResponse.json().catch(() => null)) as
    | SslcommerzInitResponse
    | null;

  if (!payload?.GatewayPageURL) {
    throw new AppError(
      502,
      payload?.failedreason || "SSLCommerz did not return a payment gateway URL"
    );
  }

  return {
    gatewayPageURL: payload.GatewayPageURL,
    orderId: order._id!.toString(),
    orderNumber: order.orderNumber,
    amount: order.subtotal,
    currency: order.currency,
    gateway: "sslcommerz" as const,
    mode: ssl.isLive ? "live" : "sandbox",
    sessionReference: sessionRef,
    gatewayConfigured: true,
    clientUrl: env.frontendUrl,
  };
}

async function findOrderByCallback(orderId?: string, tranId?: string) {
  const db = await connectDB();
  const ordersCol = db.collection<OrderDoc>("orders");
  const cleanTranId = tranId?.trim();

  if (cleanTranId) {
    const byTran = await ordersCol.findOne({ paymentReference: cleanTranId });
    if (!byTran) return null;
    if (
      orderId &&
      ObjectId.isValid(orderId) &&
      byTran._id?.toString() !== orderId
    ) {
      return null;
    }
    return byTran;
  }

  if (orderId && ObjectId.isValid(orderId)) {
    return ordersCol.findOne({ _id: new ObjectId(orderId) });
  }

  return null;
}

async function requestSslcommerzValidation(url: string) {
  let response: globalThis.Response;
  try {
    response = await fetch(url, {
      method: "GET",
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    throw new AppError(
      502,
      `Failed to connect to SSLCommerz validation API: ${
        error instanceof Error ? error.message : "Network error"
      }`
    );
  }

  if (!response.ok) {
    throw new AppError(
      502,
      `SSLCommerz validation API returned HTTP ${response.status}`
    );
  }

  const raw = await response.json().catch(() => null);
  const data = (Array.isArray(raw) ? raw[0] : raw) as
    | SslcommerzValidationResponse
    | null;
  const isValid = data?.status === "VALID" || data?.status === "VALIDATED";
  return { isValid, data };
}

function getSslcommerzCredentials() {
  const ssl = getSslcommerzConfig();
  if (!ssl.storeId || !ssl.storePassword) {
    throw new AppError(
      400,
      "SSLCommerz credentials are missing; cannot validate transaction."
    );
  }
  return ssl;
}

export async function validateSslcommerzTransaction(valId: string) {
  const ssl = getSslcommerzCredentials();
  const cleanValId = valId.trim();
  if (!cleanValId) {
    throw new AppError(400, "val_id is required to validate transaction.");
  }

  const validationUrl = new URL(
    `${ssl.baseUrl}/validator/api/validationserverAPI.php`
  );
  validationUrl.searchParams.set("val_id", cleanValId);
  validationUrl.searchParams.set("store_id", ssl.storeId);
  validationUrl.searchParams.set("store_passwd", ssl.storePassword);
  validationUrl.searchParams.set("format", "json");

  return requestSslcommerzValidation(validationUrl.toString());
}

export async function validateSslcommerzTransactionByTranId(tranId: string) {
  const ssl = getSslcommerzCredentials();
  const cleanTranId = tranId.trim();
  if (!cleanTranId) {
    throw new AppError(400, "tran_id is required to validate transaction.");
  }

  const validationUrl = new URL(
    `${ssl.baseUrl}/validator/api/merchantTransIDvalidationAPI.php`
  );
  validationUrl.searchParams.set("tran_id", cleanTranId);
  validationUrl.searchParams.set("store_id", ssl.storeId);
  validationUrl.searchParams.set("store_passwd", ssl.storePassword);
  validationUrl.searchParams.set("format", "json");

  return requestSslcommerzValidation(validationUrl.toString());
}

function transactionMatchesOrder(
  order: OrderDoc,
  data: SslcommerzValidationResponse | null,
  expectedTranId?: string
):
  | { ok: true }
  | {
      ok: false;
      reason:
        | "missing_validation_data"
        | "tran_id_mismatch"
        | "amount_mismatch"
        | "currency_mismatch";
    } {
  if (!data) return { ok: false, reason: "missing_validation_data" };

  const validatedTranId =
    typeof data.tran_id === "string" ? data.tran_id.trim() : "";
  const orderTranId = (order.paymentReference ?? "").trim();
  const requestedTranId = expectedTranId?.trim() || "";

  if (
    !validatedTranId ||
    !orderTranId ||
    validatedTranId !== orderTranId ||
    (requestedTranId && validatedTranId !== requestedTranId)
  ) {
    return { ok: false, reason: "tran_id_mismatch" };
  }

  const validatedAmount = Number(data.amount);
  const orderAmount = Number(order.subtotal);
  if (
    !Number.isFinite(validatedAmount) ||
    !Number.isFinite(orderAmount) ||
    Math.abs(validatedAmount - orderAmount) > 0.005
  ) {
    return { ok: false, reason: "amount_mismatch" };
  }

  const validatedCurrency =
    typeof data.currency === "string" ? data.currency.trim().toUpperCase() : "";
  const orderCurrency = (order.currency ?? "").trim().toUpperCase();
  if (!validatedCurrency || validatedCurrency !== orderCurrency) {
    return { ok: false, reason: "currency_mismatch" };
  }

  return { ok: true };
}

export async function verifyAndConfirmOrderPayment(
  orderId: string,
  buyerId: string,
  input: { valId?: string; tranId?: string }
) {
  if (!ObjectId.isValid(orderId)) {
    throw new AppError(400, "Invalid Order ID");
  }

  const db = await connectDB();
  const order = await db
    .collection<OrderDoc>("orders")
    .findOne({ _id: new ObjectId(orderId) });

  if (!order) throw new AppError(404, "Order not found");
  if (order.buyerId !== buyerId) {
    throw new AppError(403, "Forbidden: You can only confirm your own order");
  }

  if (order.paymentStatus === "paid") {
    return {
      validated: true,
      alreadyPaid: true,
      order,
      transactionStatus: "VALID",
    };
  }

  const valId = input.valId?.trim();
  const tranId = input.tranId?.trim();
  if (!valId) {
    throw new AppError(
      400,
      "val_id is required to verify payment with SSLCommerz",
      "PAYMENT_VAL_ID_REQUIRED"
    );
  }

  if (tranId && order.paymentReference && tranId !== order.paymentReference) {
    throw new AppError(
      400,
      "Payment verification failed: tran_id does not match this order",
      "PAYMENT_VERIFICATION_MISMATCH"
    );
  }

  const { isValid, data } = await validateSslcommerzTransaction(valId);
  if (!isValid || !data) {
    throw new AppError(
      400,
      "Payment could not be verified with SSLCommerz",
      "PAYMENT_VALIDATION_FAILED"
    );
  }

  const match = transactionMatchesOrder(order, data, tranId);
  if (!match.ok) {
    throw new AppError(
      400,
      `Payment verification mismatch: ${match.reason}`,
      "PAYMENT_VERIFICATION_MISMATCH"
    );
  }

  const updatedOrder = await confirmOrderPayment(
    orderId,
    buyerId,
    data.tran_id?.trim() || tranId || order.paymentReference
  );

  return {
    validated: true,
    alreadyPaid: false,
    order: updatedOrder,
    transactionStatus: data.status,
  };
}

export async function processSslcommerzSuccess(params: {
  orderId?: string;
  tranId?: string;
  valId?: string;
  checkoutSource?: string;
}): Promise<{ validated: boolean; orderId?: string; tranId?: string }> {
  const order = await findOrderByCallback(params.orderId, params.tranId);
  const resolvedOrderId = order?._id?.toString() ?? params.orderId;
  const resolvedTranId = params.tranId || order?.paymentReference;

  if (!order) {
    return { validated: false, orderId: resolvedOrderId, tranId: resolvedTranId };
  }

  // Idempotent: refreshing success or duplicate IPN must not re-process stats.
  if (order.paymentStatus === "paid") {
    return { validated: true, orderId: resolvedOrderId, tranId: resolvedTranId };
  }

  const valId = params.valId?.trim();
  if (!valId) {
    console.warn("[SSLCommerz] success callback missing val_id; leaving order unchanged", {
      orderId: resolvedOrderId,
      tranId: resolvedTranId,
    });
    return { validated: false, orderId: resolvedOrderId, tranId: resolvedTranId };
  }

  let validation: { isValid: boolean; data: SslcommerzValidationResponse | null };
  try {
    validation = await validateSslcommerzTransaction(valId);
  } catch (error) {
    console.error("[SSLCommerz] validation API request failed:", {
      orderId: resolvedOrderId,
      tranId: resolvedTranId,
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return { validated: false, orderId: resolvedOrderId, tranId: resolvedTranId };
  }

  if (!validation.isValid || !validation.data) {
    console.warn("[SSLCommerz] transaction was not VALID; leaving order unchanged", {
      orderId: resolvedOrderId,
      tranId: resolvedTranId,
      status: validation.data?.status ?? null,
    });
    return { validated: false, orderId: resolvedOrderId, tranId: resolvedTranId };
  }

  const match = transactionMatchesOrder(
    order,
    validation.data,
    params.tranId
  );
  if (!match.ok) {
    console.error("[SSLCommerz] validation mismatch; refusing to mark paid", {
      orderId: resolvedOrderId,
      tranId: resolvedTranId,
      reason: match.reason,
    });
    return { validated: false, orderId: resolvedOrderId, tranId: resolvedTranId };
  }

  await confirmOrderPayment(
    order._id!.toString(),
    order.buyerId,
    validation.data.tran_id?.trim() || resolvedTranId
  );

  if (params.checkoutSource === "cart") {
    const db = await connectDB();
    await db
      .collection("carts")
      .deleteMany({ userId: order.buyerId })
      .catch(() => undefined);
  }

  return { validated: true, orderId: resolvedOrderId, tranId: resolvedTranId };
}

export async function processSslcommerzTerminalStatus(
  params: { orderId?: string; tranId?: string; valId?: string },
  requestedStatus: "failed" | "cancelled"
) {
  const order = await findOrderByCallback(params.orderId, params.tranId);
  const resolvedOrderId = order?._id?.toString() ?? params.orderId;
  const resolvedTranId = params.tranId || order?.paymentReference;

  if (!order || order.paymentStatus === "paid") {
    return {
      orderId: resolvedOrderId,
      tranId: resolvedTranId,
      updated: false,
      verified: false,
    };
  }

  let validation: { isValid: boolean; data: SslcommerzValidationResponse | null };
  try {
    const valId = params.valId?.trim();
    const tranId = (resolvedTranId ?? "").trim();
    if (valId) {
      validation = await validateSslcommerzTransaction(valId);
    } else if (tranId) {
      validation = await validateSslcommerzTransactionByTranId(tranId);
    } else {
      return {
        orderId: resolvedOrderId,
        tranId: resolvedTranId,
        updated: false,
        verified: false,
      };
    }
  } catch (error) {
    console.error("[SSLCommerz] terminal-status validation failed:", {
      orderId: resolvedOrderId,
      tranId: resolvedTranId,
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return {
      orderId: resolvedOrderId,
      tranId: resolvedTranId,
      updated: false,
      verified: false,
    };
  }

  if (validation.isValid) {
    // The gateway says this transaction is actually valid; never mark it failed.
    return {
      orderId: resolvedOrderId,
      tranId: resolvedTranId,
      updated: false,
      verified: true,
    };
  }

  const match = transactionMatchesOrder(
    order,
    validation.data,
    params.tranId
  );
  if (!match.ok) {
    console.warn("[SSLCommerz] terminal callback validation mismatch", {
      orderId: resolvedOrderId,
      tranId: resolvedTranId,
      reason: match.reason,
    });
    return {
      orderId: resolvedOrderId,
      tranId: resolvedTranId,
      updated: false,
      verified: false,
    };
  }

  const gatewayStatus = (validation.data?.status ?? "").trim().toUpperCase();
  let nextStatus: "failed" | "cancelled" | null = null;
  if (["FAILED", "FAIL"].includes(gatewayStatus)) {
    nextStatus = "failed";
  } else if (["CANCELLED", "CANCELED"].includes(gatewayStatus)) {
    nextStatus = "cancelled";
  } else if (["INVALID", "EXPIRED"].includes(gatewayStatus)) {
    nextStatus = requestedStatus;
  }

  if (!nextStatus) {
    return {
      orderId: resolvedOrderId,
      tranId: resolvedTranId,
      updated: false,
      verified: false,
    };
  }

  const db = await connectDB();
  const result = await db.collection<OrderDoc>("orders").updateOne(
    { _id: order._id, paymentStatus: { $ne: "paid" } },
    {
      $set: {
        paymentStatus: nextStatus,
        updatedAt: new Date(),
      },
    }
  );

  return {
    orderId: order._id!.toString(),
    tranId: resolvedTranId || order.paymentReference,
    updated: result.modifiedCount > 0,
    verified: true,
  };
}

export async function markOrderPaymentStatus(
  orderId: string | undefined,
  tranId: string | undefined,
  status: "failed" | "cancelled",
  valId?: string
) {
  const result = await processSslcommerzTerminalStatus(
    { orderId, tranId, valId },
    status
  );
  return { orderId: result.orderId, tranId: result.tranId };
}
