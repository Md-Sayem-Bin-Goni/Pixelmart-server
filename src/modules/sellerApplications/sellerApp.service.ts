import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db.js";
import { AppError } from "../../middlewares/errorHandler.js";
import { toObjectId } from "../../utils/objectId.js";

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

export async function getAllSellerApplications(status?: string) {
  const db = await connectDB();
  const filter: Record<string, unknown> = {};

  if (status && ["pending", "approved", "rejected"].includes(status)) {
    filter.status = status;
  }

  return db
    .collection<SellerApplicationDoc>("sellerApplications")
    .find(filter)
    .sort({ createdAt: -1 })
    .toArray();
}

export async function reviewSellerApplication(
  applicationId: string,
  adminId: string,
  payload: { status: "approved" | "rejected"; reviewNote?: string }
) {
  const db = await connectDB();
  const apps = db.collection<SellerApplicationDoc>("sellerApplications");
  const docId = toObjectId(applicationId, "Seller Application ID");

  const existing = await apps.findOne({ _id: docId });
  if (!existing) {
    throw new AppError(404, "Seller application not found");
  }

  if (existing.status !== "pending") {
    throw new AppError(400, `Application is already ${existing.status}`);
  }

  const now = new Date();
  const updatedApp = await apps.findOneAndUpdate(
    { _id: docId },
    {
      $set: {
        status: payload.status,
        reviewNote: payload.reviewNote?.trim() || "",
        reviewedBy: adminId,
        reviewedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" }
  );

  // Approve হলে ইউজারের রোল অটোমেটিক 'seller' হয়ে যাবে
  if (payload.status === "approved") {
    const userQuery = ObjectId.isValid(existing.userId)
      ? { $or: [{ _id: new ObjectId(existing.userId) }, { id: existing.userId }] }
      : { id: existing.userId };

    await db.collection("user").updateOne(userQuery, {
      $set: {
        role: "seller",
        storeName: existing.storeName,
        updatedAt: now,
      },
    });
  }

  return updatedApp;
}