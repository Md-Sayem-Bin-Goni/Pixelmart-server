import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db.js";
import { AppError } from "../../middlewares/errorHandler.js";
import { ProductDoc } from "../products/product.model.js";
import { OrderDoc, OrderItem, PaymentGateway } from "./order.model.js";
import { toObjectId } from "../../utils/objectId.js";
import { buildPaginationMeta, normalizePagination } from "../../utils/pagination.js";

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


export async function getMyOrders(buyerId: string) {
  const db = await connectDB();
  return db
    .collection<OrderDoc>("orders")
    .find({ buyerId })
    .sort({ createdAt: -1 })
    .toArray();
}

export async function getMyOrdersPaginated(
  buyerId: string,
  pageParam?: number,
  limitParam?: number
) {
  const db = await connectDB();
  const collection = db.collection<OrderDoc>("orders");
  const filter = { buyerId };
  const { page, limit, skip } = normalizePagination(pageParam, limitParam, {
    defaultLimit: 10,
    maxLimit: 50,
  });

  const [items, total] = await Promise.all([
    collection
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    collection.countDocuments(filter),
  ]);

  return {
    items,
    meta: buildPaginationMeta(page, limit, total),
  };
}

export async function getOrderById(
  orderId: string,
  requester: { id: string; role: string }
) {
  const docId = toObjectId(orderId, "Order ID");
  const db = await connectDB();
  const order = await db.collection<OrderDoc>("orders").findOne({ _id: docId });

  if (!order) {
    throw new AppError(404, "Order not found");
  }

  if (order.buyerId !== requester.id && requester.role !== "admin") {
    throw new AppError(403, "Forbidden: You do not have access to this order");
  }

  return order;
}

export async function getSellerSales(sellerId: string) {
  const db = await connectDB();
  const orders = await db
    .collection<OrderDoc>("orders")
    .find({
      paymentStatus: "paid",
      "items.sellerId": sellerId,
    })
    .sort({ paidAt: -1, createdAt: -1 })
    .toArray();

  let totalRevenue = 0;
  let totalPlatformFee = 0;
  let totalNetEarnings = 0;
  let totalUnitsSold = 0;

  const salesRows = orders.flatMap((order) =>
    order.items
      .filter((item) => item.sellerId === sellerId)
      .map((item) => {
        totalRevenue += item.lineTotal;
        totalPlatformFee += item.platformFee;
        totalNetEarnings += item.sellerNetAmount;
        totalUnitsSold += item.quantity;

        return {
          orderId: order._id?.toString(),
          orderNumber: order.orderNumber,
          paidAt: order.paidAt ?? order.createdAt,
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          lineTotal: item.lineTotal,
          platformFee: item.platformFee,
          sellerNetAmount: item.sellerNetAmount,
        };
      })
  );

  return {
    summary: {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalPlatformFee: Number(totalPlatformFee.toFixed(2)),
      totalNetEarnings: Number(totalNetEarnings.toFixed(2)),
      totalUnitsSold,
    },
    sales: salesRows,
  };
}

export async function getOrderDownloadLink(
  orderId: string,
  requester: { id: string; role: string },
  requestedProductId?: string
) {
  const db = await connectDB();
  const ordersCol = db.collection<OrderDoc>("orders");
  const productsCol = db.collection<ProductDoc>("products");
  const docId = toObjectId(orderId, "Order ID");

  const order = await ordersCol.findOne({ _id: docId });
  if (!order) throw new AppError(404, "Order not found");

  if (order.buyerId !== requester.id && requester.role !== "admin") {
    throw new AppError(403, "Forbidden: You do not have access to this order");
  }

  const paymentStatus = order.paymentStatus as string;
  if (paymentStatus !== "paid" && paymentStatus !== "completed") {
    throw new AppError(
      403,
      "Forbidden: Order payment is still pending. Complete payment before downloading."
    );
  }

  let item = order.items.find((i) => i.productId === requestedProductId);
  if (!requestedProductId) {
    if (order.items.length === 1) {
      item = order.items[0];
    } else if (order.items.length > 1) {
      throw new AppError(
        400,
        "productId query parameter is required for orders with multiple items"
      );
    }
  }
  if (!item) {
    throw new AppError(
      404,
      requestedProductId
        ? `Product ${requestedProductId} was not found in this order`
        : "This order has no downloadable items"
    );
  }

  if (!ObjectId.isValid(item.productId)) {
    throw new AppError(400, "Invalid product ID in order item");
  }
  const product = await productsCol.findOne({
    _id: new ObjectId(item.productId),
  });
  if (!product) throw new AppError(404, "Purchased product not found");

  const stored =
    product as ProductDoc & { fileUrl?: string; downloadUrl?: string };
  const storedUrl = stored.fileUrl || stored.downloadUrl;
  const rawStorageKey =
    typeof product.fileStorageKey === "string"
      ? product.fileStorageKey.trim()
      : "";
  const storageKeyAsUrl = /^https?:\/\//i.test(rawStorageKey)
    ? rawStorageKey
    : undefined;
  const downloadUrl =
    storedUrl ||
    storageKeyAsUrl ||
    `/api/products/${item.productId}/download`;

  return {
    orderId: docId.toString(),
    productId: item.productId,
    productName: product.name,
    fileType: product.fileType,
    fileSize: product.fileSize,
    storageKey: rawStorageKey,
    downloadUrl,
  };
}

export async function confirmOrderPayment(
  orderId: string,
  buyerId: string,
  paymentReference?: string
) {
  const db = await connectDB();
  const ordersCol = db.collection<OrderDoc>("orders");
  const productsCol = db.collection<ProductDoc>("products");
  const docId = toObjectId(orderId, "Order ID");

  const existing = await ordersCol.findOne({ _id: docId });
  if (!existing) throw new AppError(404, "Order not found");
  if (existing.buyerId !== buyerId) {
    throw new AppError(403, "Forbidden: You can only confirm your own order");
  }

  if (existing.paymentStatus === "paid") {
    return existing;
  }

  const now = new Date();
  // Atomic transition guard: concurrent IPN/callback retries can only mark an
  // unpaid order paid once, so product sales stats are incremented once.
  const updatedOrder = await ordersCol.findOneAndUpdate(
    { _id: docId, buyerId, paymentStatus: { $ne: "paid" } },
    {
      $set: {
        paymentStatus: "paid",
        paymentReference:
          paymentReference?.trim() ||
          existing.paymentReference ||
          `TXN-${now.getTime()}`,
        paidAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" }
  );

  if (!updatedOrder) {
    const current = await ordersCol.findOne({ _id: docId });
    if (!current) throw new AppError(404, "Order not found");
    if (current.buyerId !== buyerId) {
      throw new AppError(403, "Forbidden: You can only confirm your own order");
    }
    return current;
  }

  // Increment totalSales on each purchased product only after the single
  // successful pending -> paid transition.
  for (const item of updatedOrder.items) {
    if (ObjectId.isValid(item.productId)) {
      await productsCol.updateOne(
        { _id: new ObjectId(item.productId) },
        {
          $inc: { totalSales: item.quantity },
          $set: { updatedAt: now },
        }
      );
    }
  }

  return updatedOrder;
}