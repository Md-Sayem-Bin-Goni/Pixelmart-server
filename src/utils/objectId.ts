import { ObjectId } from "mongodb";
import { AppError } from "../middlewares/errorHandler";

export function toObjectId(id: string, label = "ID"): ObjectId {
  if (!ObjectId.isValid(id)) {
    throw new AppError(400, `Invalid ${label} format`);
  }
  return new ObjectId(id);
}