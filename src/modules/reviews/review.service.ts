import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db.js";
import { AppError } from "../../middlewares/errorHandler.js";
import { toObjectId } from "../../utils/objectId.js";
import { ReviewDoc } from "./review.model.js";

interface ProductSummary {
  _id: ObjectId;
  name?: string;
  slug?: string;
  thumbnailUrl?: string;
  sellerId?: string;
  sellerName?: string;
}

async function recalculateProductRating(productId: string, now: Date) {
  const db = await connectDB();
  const reviewsCol = db.collection<ReviewDoc>("reviews");
  const productsCol = db.collection("products");

  const stats = await reviewsCol
    .aggregate<{ _id: null; avgRating: number; count: number }>([
      { $match: { productId } },
      {
        $group: {
          _id: null,
          avgRating: { $avg: "$rating" },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();

  const averageRating = stats[0]
    ? Number(stats[0].avgRating.toFixed(1))
    : 0;
  const reviewCount = stats[0]?.count ?? 0;

  if (ObjectId.isValid(productId)) {
    await productsCol.updateOne(
      { _id: new ObjectId(productId) },
      {
        $set: {
          averageRating,
          reviewCount,
          updatedAt: now,
        },
      }
    );
  }

  return { averageRating, reviewCount };
}

async function loadProductMap(productIds: string[]) {
  const validObjectIds = Array.from(
    new Set(productIds.filter((id) => ObjectId.isValid(id)))
  ).map((id) => new ObjectId(id));

  const map = new Map<string, ProductSummary>();
  if (validObjectIds.length === 0) return map;

  const db = await connectDB();
  const products = await db
    .collection<ProductSummary>("products")
    .find(
      { _id: { $in: validObjectIds } },
      {
        projection: {
          name: 1,
          slug: 1,
          thumbnailUrl: 1,
          sellerId: 1,
          sellerName: 1,
        },
      }
    )
    .toArray();

  for (const product of products) {
    map.set(product._id.toString(), product);
  }
  return map;
}

function hydrateReviewWithProduct(
  review: ReviewDoc,
  productMap: Map<string, ProductSummary>
) {
  const product = productMap.get(review.productId);
  return {
    ...review,
    product: product
      ? {
          _id: product._id.toString(),
          name: product.name ?? "",
          slug: product.slug ?? "",
          thumbnailUrl: product.thumbnailUrl ?? "",
          sellerId: product.sellerId ?? "",
          sellerName: product.sellerName ?? "",
        }
      : null,
  };
}

export async function listProductReviews(productId: string) {
  toObjectId(productId, "Product ID");
  const db = await connectDB();

  return db
    .collection<ReviewDoc>("reviews")
    .find({ productId })
    .sort({ createdAt: -1 })
    .toArray();
}

export async function listMyReviews(userId: string) {
  const db = await connectDB();
  const reviews = await db
    .collection<ReviewDoc>("reviews")
    .find({ userId })
    .sort({ createdAt: -1 })
    .toArray();

  const productMap = await loadProductMap(reviews.map((r) => r.productId));
  return reviews.map((review) => hydrateReviewWithProduct(review, productMap));
}

export async function listSellerReviews(
  sellerId: string,
  filters: { productId?: string; rating?: number }
) {
  const db = await connectDB();
  const productsCol = db.collection<ProductSummary>("products");

  const sellerProductQuery: Record<string, unknown> = { sellerId };
  if (filters.productId) {
    const productObjId = toObjectId(filters.productId, "Product ID");
    sellerProductQuery._id = productObjId;
  }

  const sellerProducts = await productsCol
    .find(sellerProductQuery, {
      projection: {
        name: 1,
        slug: 1,
        thumbnailUrl: 1,
        sellerId: 1,
        sellerName: 1,
      },
    })
    .toArray();

  if (sellerProducts.length === 0) {
    return [];
  }

  const productMap = new Map<string, ProductSummary>();
  const productIds: string[] = [];
  for (const product of sellerProducts) {
    const id = product._id.toString();
    productMap.set(id, product);
    productIds.push(id);
  }

  const reviewFilter: Record<string, unknown> = {
    productId: { $in: productIds },
  };
  if (filters.rating !== undefined) {
    reviewFilter.rating = filters.rating;
  }

  const reviews = await db
    .collection<ReviewDoc>("reviews")
    .find(reviewFilter)
    .sort({ createdAt: -1 })
    .toArray();

  return reviews.map((review) => hydrateReviewWithProduct(review, productMap));
}

export async function listAllReviewsForAdmin() {
  const db = await connectDB();
  const reviews = await db
    .collection<ReviewDoc>("reviews")
    .find({})
    .sort({ createdAt: -1 })
    .toArray();

  const productMap = await loadProductMap(reviews.map((r) => r.productId));
  return reviews.map((review) => {
    const hydrated = hydrateReviewWithProduct(review, productMap);
    return {
      _id: hydrated._id,
      productId: hydrated.productId,
      rating: hydrated.rating,
      comment: hydrated.comment,
      createdAt: hydrated.createdAt,
      updatedAt: hydrated.updatedAt,
      reviewer: {
        userId: hydrated.userId,
        userName: hydrated.userName,
      },
      userId: hydrated.userId,
      userName: hydrated.userName,
      product: hydrated.product,
    };
  });
}

export async function upsertVerifiedReview(
  productId: string,
  user: { id: string; name: string },
  payload: { rating: number; comment: string }
) {
  const productObjectId = toObjectId(productId, "Product ID");
  const db = await connectDB();

  const productsCol = db.collection("products");
  const ordersCol = db.collection("orders");
  const reviewsCol = db.collection<ReviewDoc>("reviews");

  const product = await productsCol.findOne({ _id: productObjectId });
  if (!product) {
    throw new AppError(404, "Product not found");
  }

  // Verified purchase guard: the requester must own a paid order containing
  // this exact product.
  const paidOrder = await ordersCol.findOne({
    buyerId: user.id,
    paymentStatus: "paid",
    "items.productId": productId,
  });

  if (!paidOrder) {
    const unpaidOrder = await ordersCol.findOne({
      buyerId: user.id,
      "items.productId": productId,
    });

    if (unpaidOrder && unpaidOrder.paymentStatus !== "paid") {
      throw new AppError(
        403,
        `Forbidden: Order payment is ${unpaidOrder.paymentStatus}. Complete payment before leaving a review`,
        "ORDER_NOT_PAID"
      );
    }

    throw new AppError(
      403,
      "Forbidden: You must purchase this product before leaving a review",
      "PURCHASE_REQUIRED"
    );
  }

  const now = new Date();
  const existing = await reviewsCol.findOne({ productId, userId: user.id });

  if (existing) {
    await reviewsCol.updateOne(
      { _id: existing._id },
      {
        $set: {
          userName: user.name,
          rating: payload.rating,
          comment: payload.comment.trim(),
          updatedAt: now,
        },
      }
    );
  } else {
    await reviewsCol.insertOne({
      productId,
      userId: user.id,
      userName: user.name,
      rating: payload.rating,
      comment: payload.comment.trim(),
      createdAt: now,
      updatedAt: now,
    });
  }

  const productStats = await recalculateProductRating(productId, now);
  const review = await reviewsCol.findOne({ productId, userId: user.id });

  return {
    review,
    productStats,
  };
}

export async function updateReviewById(
  reviewId: string,
  requester: { id: string; role: string },
  payload: { rating?: number; comment?: string }
) {
  const docId = toObjectId(reviewId, "Review ID");
  const db = await connectDB();
  const reviewsCol = db.collection<ReviewDoc>("reviews");

  const existing = await reviewsCol.findOne({ _id: docId });
  if (!existing) {
    throw new AppError(404, "Review not found");
  }

  const isOwner = existing.userId === requester.id;
  const isAdmin = requester.role === "admin";
  if (!isOwner && !isAdmin) {
    throw new AppError(
      403,
      "Forbidden: You can only edit your own review"
    );
  }

  const now = new Date();
  const updateFields: Record<string, unknown> = { updatedAt: now };
  if (payload.rating !== undefined) updateFields.rating = payload.rating;
  if (payload.comment !== undefined) updateFields.comment = payload.comment.trim();

  const updated = await reviewsCol.findOneAndUpdate(
    { _id: docId },
    { $set: updateFields },
    { returnDocument: "after" }
  );

  const productStats = await recalculateProductRating(existing.productId, now);
  return {
    review: updated,
    productStats,
  };
}

export async function deleteReviewById(
  reviewId: string,
  requester: { id: string; role: string },
  moderationReason?: string
) {
  const docId = toObjectId(reviewId, "Review ID");
  const db = await connectDB();
  const reviewsCol = db.collection<ReviewDoc>("reviews");

  const existing = await reviewsCol.findOne({ _id: docId });
  if (!existing) {
    throw new AppError(404, "Review not found");
  }

  const isOwner = existing.userId === requester.id;
  const isAdmin = requester.role === "admin";
  if (!isOwner && !isAdmin) {
    throw new AppError(
      403,
      "Forbidden: You can only delete your own review"
    );
  }

  if (isAdmin && !moderationReason?.trim()) {
    throw new AppError(
      400,
      "Admin deletion requires a reason or moderationReason"
    );
  }

  await reviewsCol.deleteOne({ _id: docId });

  const now = new Date();
  const productStats = await recalculateProductRating(existing.productId, now);

  return {
    deletedId: reviewId,
    productId: existing.productId,
    ...(isAdmin ? { moderationReason: moderationReason!.trim() } : {}),
    productStats,
  };
}
