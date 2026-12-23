import express from "express";
import cors from "cors";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./config/auth";
import { env } from "./config/env";
import { errorHandler } from "./middlewares/errorHandler";
import { sendResponse } from "./utils/apiResponse";
import { userRoutes } from "./modules/users/user.route";
import { sellerAppRoutes } from "./modules/sellerApplications/sellerApp.route";
import { productRoutes } from "./modules/products/product.route";
import { orderRoutes } from "./modules/orders/order.route";
import { paymentRoutes } from "./modules/payments/payment.route";
import { reviewRoutes } from "./modules/reviews/review.route";
import { analyticsRoutes } from "./modules/analytics/analytics.route";
import { connectDB } from "./config/db";
import { requestLogger } from "./middlewares/requestLogger";
import { notFoundHandler } from "./middlewares/notFound";
import { aiRoutes } from "./routes/ai.routes";

const app = express();

if (env.nodeEnv === "production") {
  app.set("trust proxy", 1);
}

const allowedOrigins = Array.from(
  new Set([env.frontendUrl, "http://localhost:3000"].filter(Boolean))
);

// 1. CORS (সবসময় সবার আগে)
app.use(
  cors({
    origin: allowedOrigins,
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  })
);

// 2. Better Auth handler (অবশ্যই express.json() এর আগে রাখতে হবে)
app.all("/api/auth/{*splat}", toNodeHandler(auth));

// 3. Body parsers
app.use(express.json({ type: ["application/json", "application/*+json"] }));
app.use(express.urlencoded({ extended: true }));

// Health check route
app.get("/api/health", async (_req, res) => {
  try {
    const db = await connectDB();
    await db.command({ ping: 1 });
    res.status(200).json({
      success: true,
      message: "PixelMart API is healthy",
      db: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({
      success: false,
      message: "Database connection unavailable",
      db: "disconnected",
    });
  }
});

app.use(requestLogger);

// Root route
app.get("/", (_req, res) => {
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Welcome to PixelMart API",
  });
});
app.use("/api/users", userRoutes);
app.use("/api/seller-applications", sellerAppRoutes);
app.use("/api/products", productRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/ai", aiRoutes);


// 404 & Global Error Handlers
app.use(notFoundHandler);
app.use(errorHandler);

export default app;