import { connectDB } from "../../config/db.js";
import { ProductDoc } from "./product.model.js";

let indexesCreated = false;

export async function ensureProductIndexes() {
  if (indexesCreated) return;

  const db = await connectDB();
  const collection = db.collection<ProductDoc>("products");

  await Promise.all([
    collection.createIndex({ status: 1, category: 1, price: 1 }),
    collection.createIndex({ status: 1, totalSales: -1 }),
    collection.createIndex({ status: 1, createdAt: -1 }),
    collection.createIndex({ sellerId: 1, status: 1 }),
    collection.createIndex({
      name: "text",
      shortDescription: "text",
      tags: "text",
    }),
  ]);

  indexesCreated = true;
}