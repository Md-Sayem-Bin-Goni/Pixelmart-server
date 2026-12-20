import { ObjectId } from "mongodb";

export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";
export type PaymentGateway = "stripe" | "sslcommerz" | "demo";

export interface OrderItem {
  productId: string;
  productName: string;
  thumbnailUrl: string;
  fileType: string;
  sellerId: string;
  sellerName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  platformFee: number;
  sellerNetAmount: number;
}

export interface OrderDoc {
  _id?: ObjectId;
  orderNumber: string;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  items: OrderItem[];
  subtotal: number;
  platformCommissionTotal: number; // 10%
  sellerPayoutTotal: number; // 90%
  currency: "USD" | "BDT";
  paymentGateway: PaymentGateway;
  paymentStatus: PaymentStatus;
  paymentReference?: string;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}