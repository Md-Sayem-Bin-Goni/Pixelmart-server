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
  paymentGateway: z.enum(["sslcommerz"]).default("sslcommerz"),
});

export const confirmPaymentSchema = z
  .object({
    val_id: z.string().trim().min(1).optional(),
    valId: z.string().trim().min(1).optional(),
    tran_id: z.string().trim().min(1).optional(),
    tranId: z.string().trim().min(1).optional(),
    paymentReference: z.string().trim().min(1).optional(),
  })
  .refine((data) => Boolean(data.val_id || data.valId), {
    message: "val_id is required to verify payment with SSLCommerz",
    path: ["val_id"],
  });