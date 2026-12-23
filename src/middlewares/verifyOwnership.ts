import { NextFunction, Request, Response } from "express";
import { Collection, Document, ObjectId } from "mongodb";
import { AppError } from "./errorHandler.js";
import { toObjectId } from "../utils/objectId.js";

type OwnershipOptions = {
  getCollection: () => Promise<Collection<Document>>;
  paramName?: string;
  ownerField?: string;
  allowAdmin?: boolean;
  label?: string;
};

export function verifyOwnership({
  getCollection,
  paramName = "id",
  ownerField = "ownerId",
  allowAdmin = true,
  label = "resource",
}: OwnershipOptions) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        return next(new AppError(401, "Unauthorized: Authentication required"));
      }

      if (allowAdmin && req.user.role === "admin") {
        return next();
      }

      const rawParam = req.params[paramName];
      const rawId = Array.isArray(rawParam) ? rawParam[0] : rawParam;
      if (!rawId) {
        return next(new AppError(400, `Missing ${paramName} parameter`));
      }

      const docId: ObjectId = toObjectId(rawId, label);
      const collection = await getCollection();
      const doc = await collection.findOne({ _id: docId });

      if (!doc) {
        return next(new AppError(404, `${label} not found`));
      }

      const ownerValue = doc[ownerField];
      const ownerId =
        typeof ownerValue === "string"
          ? ownerValue
          : ownerValue && typeof ownerValue === "object" && "toString" in ownerValue
            ? ownerValue.toString()
            : "";

      if (!ownerId || ownerId !== req.user.id) {
        return next(
          new AppError(403, `Forbidden: You do not own this ${label}`)
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}