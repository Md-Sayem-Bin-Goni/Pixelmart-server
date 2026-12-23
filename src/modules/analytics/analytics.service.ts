import { connectDB } from "../../config/db.js";
import { OrderDoc } from "../orders/order.model.js";

export async function getAdminAnalyticsSummary() {
  const db = await connectDB();

  const [
    totalUsers,
    totalProducts,
    pendingProducts,
    approvedProducts,
    pendingSellerApps,
    paidOrders,
    recentOrders,
  ] = await Promise.all([
    db.collection("user").countDocuments(),
    db.collection("products").countDocuments(),
    db.collection("products").countDocuments({ status: "pending" }),
    db.collection("products").countDocuments({ status: "approved" }),
    db.collection("sellerApplications").countDocuments({ status: "pending" }),
    db
      .collection<OrderDoc>("orders")
      .find({ paymentStatus: "paid" })
      .toArray(),
    db
      .collection<OrderDoc>("orders")
      .find({})
      .sort({ createdAt: -1 })
      .limit(8)
      .project({
        orderNumber: 1,
        buyerName: 1,
        subtotal: 1,
        platformCommissionTotal: 1,
        sellerPayoutTotal: 1,
        currency: 1,
        paymentStatus: 1,
        createdAt: 1,
      })
      .toArray(),
  ]);

  let grossRevenue = 0;
  let platformCommission = 0;
  let sellerPayouts = 0;

  for (const order of paidOrders) {
    grossRevenue += order.subtotal ?? 0;
    platformCommission += order.platformCommissionTotal ?? 0;
    sellerPayouts += order.sellerPayoutTotal ?? 0;
  }

  return {
    counts: {
      totalUsers,
      totalProducts,
      pendingProducts,
      approvedProducts,
      pendingSellerApps,
      paidOrdersCount: paidOrders.length,
    },
    revenue: {
      grossRevenue: Number(grossRevenue.toFixed(2)),
      platformCommission: Number(platformCommission.toFixed(2)),
      sellerPayouts: Number(sellerPayouts.toFixed(2)),
    },
    recentOrders,
  };
}