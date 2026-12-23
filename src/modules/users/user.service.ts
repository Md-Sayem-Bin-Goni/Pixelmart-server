import { ObjectId } from "mongodb";
import { connectDB } from "../../config/db.js";
import { AppError } from "../../middlewares/errorHandler.js";
import { buildPaginationMeta, normalizePagination } from "../../utils/pagination.js";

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

function buildAdminUsersQuery(query: { search?: string; role?: string }) {
  const filter: Record<string, unknown> = {};

  if (query.role && ["buyer", "seller", "admin"].includes(query.role)) {
    filter.role = query.role;
  }

  if (query.search) {
    filter.$or = [
      { name: { $regex: query.search, $options: "i" } },
      { email: { $regex: query.search, $options: "i" } },
    ];
  }

  return filter;
}

const ADMIN_USER_PROJECTION = {
  name: 1,
  email: 1,
  image: 1,
  role: 1,
  isBlocked: 1,
  createdAt: 1,
};

export async function getAllUsersForAdmin(query: { search?: string; role?: string }) {
  const db = await connectDB();
  const filter = buildAdminUsersQuery(query);

  return db
    .collection("user")
    .find(filter, { projection: ADMIN_USER_PROJECTION })
    .sort({ createdAt: -1 })
    .toArray();
}

export async function getAllUsersForAdminPaginated(query: {
  search?: string;
  role?: string;
  page?: number;
  limit?: number;
}) {
  const db = await connectDB();
  const collection = db.collection("user");
  const filter = buildAdminUsersQuery(query);
  const { page, limit, skip } = normalizePagination(query.page, query.limit, {
    defaultLimit: 20,
    maxLimit: 100,
  });

  const [items, total] = await Promise.all([
    collection
      .find(filter, { projection: ADMIN_USER_PROJECTION })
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

export async function changeUserRole(targetUserId: string, newRole: "buyer" | "seller" | "admin") {
  const db = await connectDB();
  const users = db.collection("user");
  const target = await users.findOne(buildUserQuery(targetUserId));

  if (!target) {
    throw new AppError(404, "User not found");
  }

  if (target.role === "admin" && newRole !== "admin") {
    const activeAdmins = await users.countDocuments({
      role: "admin",
      isBlocked: { $ne: true },
    });
    if (activeAdmins <= 1) {
      throw new AppError(400, "Cannot demote the only active Admin account");
    }
  }

  const result = await users.findOneAndUpdate(
    buildUserQuery(targetUserId),
    { $set: { role: newRole, updatedAt: new Date() } },
    {
      returnDocument: "after",
      projection: { name: 1, email: 1, role: 1, isBlocked: 1, updatedAt: 1 },
    }
  );

  return result;
}

export async function setUserBlockStatus(targetUserId: string, isBlocked: boolean) {
  const db = await connectDB();
  const users = db.collection("user");
  const target = await users.findOne(buildUserQuery(targetUserId));

  if (!target) {
    throw new AppError(404, "User not found");
  }

  if (target.role === "admin" && isBlocked) {
    const activeAdmins = await users.countDocuments({
      role: "admin",
      isBlocked: { $ne: true },
    });
    if (activeAdmins <= 1) {
      throw new AppError(400, "Cannot block the only active Admin account");
    }
  }

  const result = await users.findOneAndUpdate(
    buildUserQuery(targetUserId),
    { $set: { isBlocked, updatedAt: new Date() } },
    {
      returnDocument: "after",
      projection: { name: 1, email: 1, role: 1, isBlocked: 1, updatedAt: 1 },
    }
  );

  return result;
}