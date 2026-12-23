import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db.js";
import { AppError } from "../../middlewares/errorHandler.js";
import { toObjectId } from "../../utils/objectId.js";
import { ReviewDoc } from "./review.model.js";

export async function listProductReviews(productId: string) {
  toObjectId(productId, "Product ID");
  const db = await connectDB();

  return db
    .collection<ReviewDoc>("reviews")
    .find({ productId })
    .sort({ createdAt: -1 })
    .toArray();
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

  // Verified purchase guard
  const paidOrder = await ordersCol.findOne({
    buyerId: user.id,
    paymentStatus: "paid",
    "items.productId": productId,
  });

  if (!paidOrder) {
    throw new AppError(
      403,
      "Forbidden: You must purchase this product before leaving a review"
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

  // Recalculate product rating & count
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

  await productsCol.updateOne(
    { _id: productObjectId },
    {
      $set: {
        averageRating,
        reviewCount,
        updatedAt: now,
      },
    }
  );

  const review = await reviewsCol.findOne({ productId, userId: user.id });
  return {
    review,
    productStats: { averageRating, reviewCount },
  };
}