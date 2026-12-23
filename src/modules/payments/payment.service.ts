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

  if (orderId && ObjectId.isValid(orderId)) {
    const byId = await ordersCol.findOne({ _id: new ObjectId(orderId) });
    if (byId) return byId;
  }

  if (tranId) {
    return ordersCol.findOne({ paymentReference: tranId });
  }

  return null;
}

export async function validateSslcommerzTransaction(valId: string) {
  const ssl = getSslcommerzConfig();
  if (!ssl.storeId || !ssl.storePassword) {
    throw new AppError(
      400,
      "SSLCommerz credentials are missing; cannot validate transaction."
    );
  }

  const validationUrl = new URL(`${ssl.baseUrl}/validator/api/validationserverAPI.php`);
  validationUrl.searchParams.set("val_id", valId);
  validationUrl.searchParams.set("store_id", ssl.storeId);
  validationUrl.searchParams.set("store_passwd", ssl.storePassword);
  validationUrl.searchParams.set("format", "json");

  const response = await fetch(validationUrl.toString(), {
    method: "GET",
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new AppError(
      502,
      `SSLCommerz validation API returned HTTP ${response.status}`
    );
  }

  const data = (await response.json().catch(() => null)) as
    | SslcommerzValidationResponse
    | null;

  const isValid = data?.status === "VALID" || data?.status === "VALIDATED";
  return { isValid, data };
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

  if (order.paymentStatus === "paid") {
    return { validated: true, orderId: resolvedOrderId, tranId: resolvedTranId };
  }

  if (!params.valId) {
    await markOrderPaymentStatus(resolvedOrderId, resolvedTranId, "failed");
    return { validated: false, orderId: resolvedOrderId, tranId: resolvedTranId };
  }

  const { isValid } = await validateSslcommerzTransaction(params.valId);
  if (!isValid) {
    await markOrderPaymentStatus(resolvedOrderId, resolvedTranId, "failed");
    return { validated: false, orderId: resolvedOrderId, tranId: resolvedTranId };
  }

  await confirmOrderPayment(order._id!.toString(), order.buyerId, resolvedTranId);

  if (params.checkoutSource === "cart") {
    const db = await connectDB();
    await db
      .collection("carts")
      .deleteMany({ userId: order.buyerId })
      .catch(() => undefined);
  }

  return { validated: true, orderId: resolvedOrderId, tranId: resolvedTranId };
}

export async function markOrderPaymentStatus(
  orderId: string | undefined,
  tranId: string | undefined,
  status: "failed" | "cancelled"
) {
  const order = await findOrderByCallback(orderId, tranId);
  if (!order || order.paymentStatus === "paid") {
    return { orderId: order?._id?.toString() ?? orderId, tranId };
  }

  const db = await connectDB();
  await db.collection<OrderDoc>("orders").updateOne(
    { _id: order._id },
    {
      $set: {
        paymentStatus: status,
        updatedAt: new Date(),
      },
    }
  );

  return { orderId: order._id!.toString(), tranId: tranId || order.paymentReference };
}
