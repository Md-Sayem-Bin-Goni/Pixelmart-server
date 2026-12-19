import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db";
import { AppError } from "../../middlewares/errorHandler";

export interface SellerApplicationDoc {
  _id?: ObjectId;
  userId: string;
  userEmail: string;
  userName: string;
  storeName: string;
  storeDescription: string;
  portfolioUrl?: string;
  specialty?: string;
  status: "pending" | "approved" | "rejected";
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export async function createSellerApplication(
  user: { id: string; email: string; name: string; role: string },
  payload: {
    storeName: string;
    storeDescription: string;
    portfolioUrl?: string;
    specialty?: string;
  }
) {
  if (user.role === "seller") {
    throw new AppError(400, "You are already a Seller");
  }
  if (user.role === "admin") {
    throw new AppError(400, "Admins do not need to apply for a Seller account");
  }

  const db = await connectDB();
  const collection = db.collection<SellerApplicationDoc>("sellerApplications");

  const existingPending = await collection.findOne({
    userId: user.id,
    status: "pending",
  });

  if (existingPending) {
    throw new AppError(409, "You already have a pending seller application");
  }

  const now = new Date();
  const doc: SellerApplicationDoc = {
    userId: user.id,
    userEmail: user.email,
    userName: user.name,
    storeName: payload.storeName.trim(),
    storeDescription: payload.storeDescription.trim(),
    portfolioUrl: payload.portfolioUrl?.trim() || "",
    specialty: payload.specialty?.trim() || "",
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };

  const result = await collection.insertOne(doc);
  return { _id: result.insertedId, ...doc };
}

export async function getMySellerApplication(userId: string) {
  const db = await connectDB();
  const appDoc = await db
    .collection<SellerApplicationDoc>("sellerApplications")
    .findOne({ userId }, { sort: { createdAt: -1 } });

  return appDoc;
}