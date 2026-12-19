import { ObjectId } from "mongodb";

export type ProductStatus = "pending" | "approved" | "rejected" | "archived";

export interface ProductDoc {
  _id?: ObjectId;
  name: string;
  slug: string;
  category: string;
  shortDescription: string;
  fullDescription: string;
  thumbnailUrl: string;
  previewImages: string[];
  fileStorageKey: string; // Private storage identifier (never expose directly)
  fileType: string; // e.g., "ZIP", "FIG", "PDF", "PSD"
  fileSize: string; // e.g., "24 MB"
  price: number;
  discountPrice?: number | null;
  tags: string[];
  sellerId: string;
  sellerName: string;
  status: ProductStatus;
  rejectionReason?: string;
  totalSales: number;
  averageRating: number;
  reviewCount: number;
  createdAt: Date;
  updatedAt: Date;
}