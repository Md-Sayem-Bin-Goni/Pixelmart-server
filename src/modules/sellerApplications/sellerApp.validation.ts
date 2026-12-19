import { z } from "zod";

export const createSellerAppSchema = z.object({
  storeName: z.string().min(2, "Store name must be at least 2 characters").max(80),
  storeDescription: z.string().min(15, "Store description must be at least 15 characters").max(600),
  portfolioUrl: z.string().url("Portfolio URL must be valid").optional().or(z.literal("")),
  specialty: z.string().max(100).optional().or(z.literal("")),
});