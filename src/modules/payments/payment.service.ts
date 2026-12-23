import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db";
import { env } from "../../config/env";
import { AppError } from "../../middlewares/errorHandler";
import { OrderDoc, PaymentGateway } from "../orders/order.model";
import { confirmOrderPayment } from "../orders/order.service";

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
  orderId: string,
  buyerId: string,
  gateway: PaymentGateway,
  requestOrigin?: string
) {
  const db = await connectDB();
  const ordersCol = db.collection<OrderDoc>("orders");

  if (!ObjectId.isValid(orderId)) {
    throw new AppError(400, "Invalid Order ID");
  }

  const order = await ordersCol.findOne({ _id: new ObjectId(orderId) });
  if (!order) throw new AppError(404, "Order not found");
  if (order.buyerId !== buyerId) {
    throw new AppError(403, "Forbidden: You can only pay for your own order");
  }
  if (order.paymentStatus === "paid") {
    throw new AppError(400, "Order is already paid");
  }

  const sessionRef = `${gateway.toUpperCase()}_${order.orderNumber}_${Date.now()}`;

  await ordersCol.updateOne(
    { _id: order._id },
    {
      $set: {
        paymentGateway: gateway,
        paymentReference: sessionRef,
        updatedAt: new Date(),
      },
    }
  );

  if (gateway === "sslcommerz") {
    const ssl = getSslcommerzConfig();
    if (!ssl.storeId || !ssl.storePassword) {
      throw new AppError(
        400,
        "SSLCommerz is not configured. Please set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD."
      );
    }

    const serverBaseUrl = normalizeBaseUrl(
      process.env.BETTER_AUTH_URL?.trim() || requestOrigin || env.betterAuthUrl
    );
    const productNames = order.items.map((item) => item.productName).join(", ").slice(0, 250);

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
      cus_name: order.buyerName || "PixelMart Buyer",
      cus_email: order.buyerEmail || "buyer@pixelmart.local",
      cus_add1: "Online",
      cus_city: "Dhaka",
      cus_country: "Bangladesh",
      cus_phone: "01700000000",
      value_a: order._id!.toString(),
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
      orderId: order._id!.toString(),
      orderNumber: order.orderNumber,
      amount: order.subtotal,
      currency: order.currency,
      gateway,
      mode: ssl.isLive ? "live" : "sandbox",
      sessionReference: sessionRef,
      gatewayConfigured: true,
      gatewayUrl: payload.GatewayPageURL,
      paymentUrl: payload.GatewayPageURL,
      clientUrl: env.frontendUrl,
    };
  }

  const hasStripeKey = Boolean(process.env.STRIPE_SECRET_KEY);

  return {
    orderId: order._id!.toString(),
    orderNumber: order.orderNumber,
    amount: order.subtotal,
    currency: order.currency,
    gateway,
    sessionReference: sessionRef,
    gatewayConfigured: gateway === "stripe" ? hasStripeKey : true,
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
}): Promise<{ validated: boolean; orderId?: string; tranId?: string }> {
  const order = await findOrderByCallback(params.orderId, params.tranId);
  const resolvedOrderId = order?._id?.toString() ?? params.orderId;
  const resolvedTranId = params.tranId || order?.paymentReference;

  if (!order || !params.valId) {
    return { validated: false, orderId: resolvedOrderId, tranId: resolvedTranId };
  }

  const { isValid } = await validateSslcommerzTransaction(params.valId);
  if (!isValid) {
    await markOrderPaymentFailed(resolvedOrderId, resolvedTranId);
    return { validated: false, orderId: resolvedOrderId, tranId: resolvedTranId };
  }

  await confirmOrderPayment(order._id!.toString(), order.buyerId, resolvedTranId);
  return { validated: true, orderId: resolvedOrderId, tranId: resolvedTranId };
}

export async function markOrderPaymentFailed(orderId?: string, tranId?: string) {
  const order = await findOrderByCallback(orderId, tranId);
  if (!order || order.paymentStatus === "paid") {
    return { orderId: order?._id?.toString() ?? orderId, tranId };
  }

  const db = await connectDB();
  await db.collection<OrderDoc>("orders").updateOne(
    { _id: order._id },
    {
      $set: {
        paymentStatus: "failed",
        updatedAt: new Date(),
      },
    }
  );

  return { orderId: order._id!.toString(), tranId: tranId || order.paymentReference };
}