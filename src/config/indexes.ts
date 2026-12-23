import { connectDB } from "./db.js";
import { ensureProductIndexes } from "../modules/products/product.indexes.js";

let initialized = false;

export async function ensureAllIndexes() {
  if (initialized) return;

  const db = await connectDB();

  await Promise.all([
    ensureProductIndexes(),
    db.collection("orders").createIndex({ buyerId: 1, createdAt: -1 }),
    db.collection("orders").createIndex({ paymentStatus: 1, "items.sellerId": 1 }),
    db.collection("orders").createIndex({ orderNumber: 1 }, { unique: true }),
    db.collection("reviews").createIndex({ productId: 1, userId: 1 }, { unique: true }),
    db.collection("sellerApplications").createIndex({ userId: 1, createdAt: -1 }),
  ]);

  initialized = true;
}