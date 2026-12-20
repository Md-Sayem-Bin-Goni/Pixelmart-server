import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db";
import { AppError } from "../../middlewares/errorHandler";
import { env } from "../../config/env";
import { OrderDoc, PaymentGateway } from "../orders/order.model";

export async function initializePayment(
  orderId: string,
  buyerId: string,
  gateway: PaymentGateway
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

  const hasStripeKey = Boolean(process.env.STRIPE_SECRET_KEY);
  const hasSslStore = Boolean(process.env.SSLCOMMERZ_STORE_ID);

  return {
    orderId: order._id!.toString(),
    orderNumber: order.orderNumber,
    amount: order.subtotal,
    currency: order.currency,
    gateway,
    sessionReference: sessionRef,
    gatewayConfigured:
      gateway === "stripe"
        ? hasStripeKey
        : gateway === "sslcommerz"
        ? hasSslStore
        : true,
clientUrl: env.frontendUrl,  };
}