import { ObjectId } from "mongodb";

export interface ReviewDoc {
  _id?: ObjectId;
  productId: string;
  userId: string;
  userName: string;
  rating: number; // 1 to 5
  comment: string;
  createdAt: Date;
  updatedAt: Date;
}