import { z } from "zod";

export const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1).max(20).default(1),
      })
    )
    .min(1, "At least one item is required"),
  currency: z.enum(["USD", "BDT"]).default("USD"),
  paymentGateway: z.enum(["stripe", "sslcommerz", "demo"]).default("stripe"),
});