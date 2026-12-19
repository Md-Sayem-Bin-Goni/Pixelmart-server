import { z } from "zod";

export const createProductSchema = z.object({
  name: z.string().min(3).max(120),
  category: z.string().min(2).max(60),
  shortDescription: z.string().min(10).max(240),
  fullDescription: z.string().min(20).max(5000),
  thumbnailUrl: z.string().url(),
  previewImages: z.array(z.string().url()).max(6).default([]),
  fileStorageKey: z.string().min(3).max(300),
  fileType: z.string().min(2).max(20),
  fileSize: z.string().min(2).max(30),
  price: z.number().min(0),
  discountPrice: z.number().min(0).nullable().optional(),
  tags: z.array(z.string().min(1).max(30)).max(15).default([]),
});

export const updateProductSchema = createProductSchema.partial();

export const rejectProductSchema = z.object({
  rejectionReason: z.string().min(5, "Rejection reason is required").max(500),
});