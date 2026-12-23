import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db.js";
import { AppError } from "../../middlewares/errorHandler.js";
import { ensureProductIndexes } from "./product.indexes.js";
import { ProductDoc } from "./product.model.js";
import { toObjectId } from "../../utils/objectId.js";
import { buildPaginationMeta, normalizePagination } from "../../utils/pagination.js";

export interface ProductQueryParams {
  search?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  fileType?: string;
  sort?: "price_asc" | "price_desc" | "newest" | "popular";
  page?: number;
  limit?: number;
}

const PUBLIC_PROJECTION = {
  fileStorageKey: 0, // Private file identifier কখনো public response-এ যাবে না
};

export async function queryPublicProducts(params: ProductQueryParams) {
  await ensureProductIndexes();
  const db = await connectDB();
  const collection = db.collection<ProductDoc>("products");

  const filter: Record<string, unknown> = { status: "approved" };

  if (params.category && params.category !== "all") {
    filter.category = { $regex: `^${params.category}$`, $options: "i" };
  }

  if (params.fileType && params.fileType !== "all") {
    filter.fileType = { $regex: `^${params.fileType}$`, $options: "i" };
  }

  if (params.minRating !== undefined && !Number.isNaN(params.minRating)) {
    filter.averageRating = { $gte: params.minRating };
  }

  if (params.minPrice !== undefined || params.maxPrice !== undefined) {
    const priceCond: Record<string, number> = {};
    if (params.minPrice !== undefined && !Number.isNaN(params.minPrice)) {
      priceCond.$gte = params.minPrice;
    }
    if (params.maxPrice !== undefined && !Number.isNaN(params.maxPrice)) {
      priceCond.$lte = params.maxPrice;
    }
    if (Object.keys(priceCond).length > 0) {
      filter.price = priceCond;
    }
  }

  if (params.search && params.search.trim()) {
    const regex = { $regex: params.search.trim(), $options: "i" };
    filter.$or = [
      { name: regex },
      { shortDescription: regex },
      { tags: regex },
      { sellerName: regex },
    ];
  }

  let sortOption: Record<string, 1 | -1> = { createdAt: -1 };
  switch (params.sort) {
    case "price_asc":
      sortOption = { price: 1, createdAt: -1 };
      break;
    case "price_desc":
      sortOption = { price: -1, createdAt: -1 };
      break;
    case "popular":
      sortOption = { totalSales: -1, averageRating: -1 };
      break;
    case "newest":
    default:
      sortOption = { createdAt: -1 };
      break;
  }

  const { page, limit, skip } = normalizePagination(params.page, params.limit, {
    defaultLimit: 12,
    maxLimit: 50,
  });

  const [items, total] = await Promise.all([
    collection
      .find(filter, { projection: PUBLIC_PROJECTION })
      .sort(sortOption)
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

export async function getFeaturedProducts(limit = 6) {
  await ensureProductIndexes();
  const db = await connectDB();
  return db
    .collection<ProductDoc>("products")
    .find({ status: "approved" }, { projection: PUBLIC_PROJECTION })
    .sort({ averageRating: -1, totalSales: -1, createdAt: -1 })
    .limit(limit)
    .toArray();
}

export async function getTrendingProducts(limit = 8) {
  await ensureProductIndexes();
  const db = await connectDB();
  return db
    .collection<ProductDoc>("products")
    .find({ status: "approved" }, { projection: PUBLIC_PROJECTION })
    .sort({ totalSales: -1, createdAt: -1 })
    .limit(limit)
    .toArray();
}

export async function getPublicProductByIdOrSlug(idOrSlug: string) {
  const db = await connectDB();
  const query: Record<string, unknown> = { status: "approved" };

  if (ObjectId.isValid(idOrSlug)) {
    query.$or = [{ _id: new ObjectId(idOrSlug) }, { slug: idOrSlug }];
  } else {
    query.slug = idOrSlug;
  }

  const product = await db
    .collection<ProductDoc>("products")
    .findOne(query, { projection: PUBLIC_PROJECTION });

  if (!product) {
    throw new AppError(404, "Approved product not found");
  }
  return product;
}


function createSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return `${base}-${Date.now().toString(36)}`;
}

export async function createSellerProduct(
  seller: { id: string; name: string },
  payload: {
    name: string;
    category: string;
    shortDescription: string;
    fullDescription: string;
    thumbnailUrl: string;
    previewImages?: string[];
    fileStorageKey: string;
    fileType: string;
    fileSize: string;
    price: number;
    discountPrice?: number | null;
    tags?: string[];
  }
) {
  const db = await connectDB();
  const collection = db.collection<ProductDoc>("products");
  const now = new Date();

  const doc: ProductDoc = {
    name: payload.name.trim(),
    slug: createSlug(payload.name),
    category: payload.category.trim(),
    shortDescription: payload.shortDescription.trim(),
    fullDescription: payload.fullDescription.trim(),
    thumbnailUrl: payload.thumbnailUrl,
    previewImages: payload.previewImages ?? [],
    fileStorageKey: payload.fileStorageKey,
    fileType: payload.fileType.toUpperCase(),
    fileSize: payload.fileSize,
    price: payload.price,
    discountPrice: payload.discountPrice ?? null,
    tags: (payload.tags ?? []).map((t) => t.trim().toLowerCase()),
    sellerId: seller.id,
    sellerName: seller.name,
    status: "pending", // Seller নিজে approve করতে পারবে না
    totalSales: 0,
    averageRating: 0,
    reviewCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  const result = await collection.insertOne(doc);
  return { _id: result.insertedId, ...doc };
}

export async function getMySellerProducts(sellerId: string) {
  const db = await connectDB();
  return db
    .collection<ProductDoc>("products")
    .find({ sellerId }, { projection: { fileStorageKey: 0 } })
    .sort({ createdAt: -1 })
    .toArray();
}

export async function getMySellerProductsPaginated(
  sellerId: string,
  pageParam?: number,
  limitParam?: number
) {
  const db = await connectDB();
  const collection = db.collection<ProductDoc>("products");
  const filter = { sellerId };
  const { page, limit, skip } = normalizePagination(pageParam, limitParam, {
    defaultLimit: 12,
    maxLimit: 50,
  });

  const [items, total] = await Promise.all([
    collection
      .find(filter, { projection: { fileStorageKey: 0 } })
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

export async function updateSellerProduct(
  productId: string,
  sellerId: string,
  payload: Partial<{
    name: string;
    category: string;
    shortDescription: string;
    fullDescription: string;
    thumbnailUrl: string;
    previewImages: string[];
    fileStorageKey: string;
    fileType: string;
    fileSize: string;
    price: number;
    discountPrice: number | null;
    tags: string[];
  }>
) {
  const db = await connectDB();
  const collection = db.collection<ProductDoc>("products");
  const docId = toObjectId(productId, "Product ID");

  const existing = await collection.findOne({ _id: docId });
  if (!existing) throw new AppError(404, "Product not found");
  if (existing.sellerId !== sellerId) {
    throw new AppError(403, "Forbidden: You can only update your own products");
  }

  const majorChange =
    payload.name !== undefined ||
    payload.price !== undefined ||
    payload.fileStorageKey !== undefined ||
    payload.fullDescription !== undefined;

  const updateFields: Record<string, unknown> = {
    ...payload,
    updatedAt: new Date(),
  };

  if (majorChange && existing.status === "approved") {
    updateFields.status = "pending";
    updateFields.rejectionReason = "";
  }

  const updated = await collection.findOneAndUpdate(
    { _id: docId },
    { $set: updateFields },
    { returnDocument: "after", projection: { fileStorageKey: 0 } }
  );

  return updated;
}

export async function deleteSellerProduct(productId: string, sellerId: string) {
  const db = await connectDB();
  const collection = db.collection<ProductDoc>("products");
  const docId = toObjectId(productId, "Product ID");

  const existing = await collection.findOne({ _id: docId });
  if (!existing) throw new AppError(404, "Product not found");
  if (existing.sellerId !== sellerId) {
    throw new AppError(403, "Forbidden: You can only delete your own products");
  }

  await collection.deleteOne({ _id: docId });
  return { deletedId: productId };
}

export async function getAllProductsForAdmin(status?: string) {
  const db = await connectDB();
  const filter: Record<string, unknown> = {};
  if (status && ["pending", "approved", "rejected", "archived"].includes(status)) {
    filter.status = status;
  }

  return db
    .collection<ProductDoc>("products")
    .find(filter)
    .sort({ createdAt: -1 })
    .toArray();
}

export async function moderateProductStatus(
  productId: string,
  status: "approved" | "rejected" | "archived",
  rejectionReason?: string
) {
  const db = await connectDB();
  const collection = db.collection<ProductDoc>("products");
  const docId = toObjectId(productId, "Product ID");

  const existing = await collection.findOne({ _id: docId });
  if (!existing) throw new AppError(404, "Product not found");

  if (status === "rejected" && (!rejectionReason || rejectionReason.trim().length < 5)) {
    throw new AppError(400, "Rejection reason is required (min 5 characters)");
  }

  const updateFields: Record<string, unknown> = {
    status,
    updatedAt: new Date(),
  };

  if (status === "rejected") {
    updateFields.rejectionReason = rejectionReason!.trim();
  } else if (status === "approved") {
    updateFields.rejectionReason = "";
  }

  return collection.findOneAndUpdate(
    { _id: docId },
    { $set: updateFields },
    { returnDocument: "after", projection: { fileStorageKey: 0 } }
  );
}

export async function adminDeleteProduct(productId: string) {
  const db = await connectDB();
  const collection = db.collection<ProductDoc>("products");
  const docId = toObjectId(productId, "Product ID");

  const deleted = await collection.findOneAndDelete({ _id: docId });
  if (!deleted) throw new AppError(404, "Product not found");
  return { deletedId: productId };
}

export async function getVerifiedDownloadKey(productId: string, buyerId: string) {
  const db = await connectDB();
  const docId = toObjectId(productId, "Product ID");

  const product = await db.collection<ProductDoc>("products").findOne({ _id: docId });
  if (!product) throw new AppError(404, "Product not found");

  const paidOrder = await db.collection("orders").findOne({
    buyerId,
    paymentStatus: "paid",
    "items.productId": productId,
  });

  if (!paidOrder) {
    throw new AppError(403, "Forbidden: Purchase required before downloading this asset");
  }

  return {
    productId,
    productName: product.name,
    fileType: product.fileType,
    fileSize: product.fileSize,
    storageKey: product.fileStorageKey,
    orderId: String(paidOrder._id),
  };
}