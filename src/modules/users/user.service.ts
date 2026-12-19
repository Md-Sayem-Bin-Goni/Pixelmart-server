import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db";
import { AppError } from "../../middlewares/errorHandler";

function buildUserQuery(userId: string) {
  if (ObjectId.isValid(userId)) {
    return { $or: [{ _id: new ObjectId(userId) }, { id: userId }] };
  }
  return { id: userId };
}

export async function getMyProfile(userId: string) {
  const db = await connectDB();
  const user = await db.collection("user").findOne(buildUserQuery(userId), {
    projection: {
      name: 1,
      email: 1,
      image: 1,
      role: 1,
      isBlocked: 1,
      phone: 1,
      bio: 1,
      createdAt: 1,
    },
  });

  if (!user) {
    throw new AppError(404, "User not found");
  }
  return user;
}

export async function updateMyProfile(
  userId: string,
  payload: { name?: string; image?: string; phone?: string; bio?: string }
) {
  const db = await connectDB();
  const updateFields: Record<string, unknown> = { updatedAt: new Date() };

  if (payload.name !== undefined) updateFields.name = payload.name;
  if (payload.image !== undefined) updateFields.image = payload.image;
  if (payload.phone !== undefined) updateFields.phone = payload.phone;
  if (payload.bio !== undefined) updateFields.bio = payload.bio;

  const result = await db.collection("user").findOneAndUpdate(
    buildUserQuery(userId),
    { $set: updateFields },
    {
      returnDocument: "after",
      projection: {
        name: 1,
        email: 1,
        image: 1,
        role: 1,
        isBlocked: 1,
        phone: 1,
        bio: 1,
        updatedAt: 1,
      },
    }
  );

  if (!result) {
    throw new AppError(404, "User not found");
  }
  return result;
}