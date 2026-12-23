import { z } from "zod";

export const createReviewSchema = z.object({
  rating: z.number().int().min(1, "Rating must be between 1 and 5").max(5, "Rating must be between 1 and 5"),
  comment: z
    .string()
    .trim()
    .min(3, "Comment must be at least 3 characters")
    .max(500, "Comment must be at most 500 characters"),
});

export const updateReviewSchema = z
  .object({
    rating: z
      .number()
      .int()
      .min(1, "Rating must be between 1 and 5")
      .max(5, "Rating must be between 1 and 5")
      .optional(),
    comment: z
      .string()
      .trim()
      .min(3, "Comment must be at least 3 characters")
      .max(500, "Comment must be at most 500 characters")
      .optional(),
  })
  .refine((data) => data.rating !== undefined || data.comment !== undefined, {
    message: "At least one of rating or comment is required",
  });

export const adminDeleteReviewSchema = z
  .object({
    reason: z.string().trim().min(3, "Moderation reason must be at least 3 characters").max(500).optional(),
    moderationReason: z
      .string()
      .trim()
      .min(3, "Moderation reason must be at least 3 characters")
      .max(500)
      .optional(),
  })
  .refine((data) => Boolean(data.reason || data.moderationReason), {
    message: "Admin deletion requires a reason or moderationReason",
  });