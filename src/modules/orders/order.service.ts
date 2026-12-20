import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db";
import { AppError } from "../../middlewares/errorHandler";
import { ProductDoc } from "../products/product.model";
import { OrderDoc, OrderItem, PaymentGateway } from "./order.model";

const COMMISSION_RATE = 0.1; // 10% platform commission

function generateOrderNumber(): string {
  const random = Math.floor(100000 + Math.random() * 900000);
  return `PM-${Date.now().toString().slice(-5)}-${random}`;
}

export async function createOrder(
  buyer: { id: string; name: string; email: string },
  payload: {
    items: Array<{ productId: string; quantity: number }>;
    currency: "USD" | "BDT";
    paymentGateway: PaymentGateway;
  }
) {
  const db = await connectDB();
  const productsCol = db.collection<ProductDoc>("products");
  const ordersCol = db.collection<OrderDoc>("orders");

  // Merge duplicate productIds in request
  const qtyMap = new Map<string, number>();
  for (const item of payload.items) {
    qtyMap.set(item.productId, (qtyMap.get(item.productId) ?? 0) + item.quantity);
  }

  const orderItems: OrderItem[] = [];
  let subtotal = 0;
  let platformCommissionTotal = 0;
  let sellerPayoutTotal = 0;

  for (const [productId, quantity] of qtyMap.entries()) {
    if (!ObjectId.isValid(productId)) {
      throw new AppError(400, `Invalid product ID: ${productId}`);
    }

    const product = await productsCol.findOne({
      _id: new ObjectId(productId),
      status: "approved",
    });

    if (!product) {
      throw new AppError(404, `Approved product not found: ${productId}`);
    }

    const effectivePrice =
      product.discountPrice !== undefined &&
      product.discountPrice !== null &&
      product.discountPrice >= 0
        ? product.discountPrice
        : product.price;

    const lineTotal = Number((effectivePrice * quantity).toFixed(2));
    const platformFee = Number((lineTotal * COMMISSION_RATE).toFixed(2));
    const sellerNetAmount = Number((lineTotal - platformFee).toFixed(2));

    subtotal += lineTotal;
    platformCommissionTotal += platformFee;
    sellerPayoutTotal += sellerNetAmount;

    orderItems.push({
      productId: product._id!.toString(),
      productName: product.name,
      thumbnailUrl: product.thumbnailUrl,
      fileType: product.fileType,
      sellerId: product.sellerId,
      sellerName: product.sellerName,
      unitPrice: effectivePrice,
      quantity,
      lineTotal,
      platformFee,
      sellerNetAmount,
    });
  }

  const now = new Date();
  const orderDoc: OrderDoc = {
    orderNumber: generateOrderNumber(),
    buyerId: buyer.id,
    buyerName: buyer.name,
    buyerEmail: buyer.email,
    items: orderItems,
    subtotal: Number(subtotal.toFixed(2)),
    platformCommissionTotal: Number(platformCommissionTotal.toFixed(2)),
    sellerPayoutTotal: Number(sellerPayoutTotal.toFixed(2)),
    currency: payload.currency,
    paymentGateway: payload.paymentGateway,
    paymentStatus: "pending",
    createdAt: now,
    updatedAt: now,
  };

  const result = await ordersCol.insertOne(orderDoc);
  return { _id: result.insertedId, ...orderDoc };
}