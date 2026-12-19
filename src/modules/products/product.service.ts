import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db";
import { AppError } from "../../middlewares/errorHandler";
import { ensureProductIndexes } from "./product.indexes";
import { ProductDoc } from "./product.model";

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

  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(50, Math.max(1, params.limit ?? 12));
  const skip = (page - 1) * limit;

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
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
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