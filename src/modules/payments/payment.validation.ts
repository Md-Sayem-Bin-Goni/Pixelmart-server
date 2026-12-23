import { z } from "zod";

const paymentItemSchema = z.object({
  productId: z.string().trim().min(1, "productId is required"),
  quantity: z.number().int().min(1).max(20).optional(),
});

export const initializePaymentSchema = z
  .object({
    orderId: z.string().trim().min(1).optional(),
    productId: z.string().trim().min(1).optional(),
    quantity: z.number().int().min(1).max(20).optional(),
    items: z.array(paymentItemSchema).min(1).max(50).optional(),
    currency: z.enum(["USD", "BDT"]).optional(),
    isCartCheckout: z.boolean().optional(),
  })
  .refine(
    (data) =>
      Boolean(data.orderId) ||
      Boolean(data.productId) ||
      Boolean(data.items && data.items.length > 0),
    {
      message: "Either orderId, productId, or items is required",
      path: ["orderId"],
    }
  );
