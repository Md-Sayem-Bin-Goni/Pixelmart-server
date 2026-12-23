import express from "express";
import cors from "cors";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./config/auth.js";
import { env } from "./config/env.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import { sendResponse } from "./utils/apiResponse.js";
import { userRoutes } from "./modules/users/user.route.js";
import { sellerAppRoutes } from "./modules/sellerApplications/sellerApp.route.js";
import { productRoutes } from "./modules/products/product.route.js";
import { orderRoutes } from "./modules/orders/order.route.js";
import { paymentRoutes } from "./modules/payments/payment.route.js";
import { reviewRoutes } from "./modules/reviews/review.route.js";
import { analyticsRoutes } from "./modules/analytics/analytics.route.js";
import { uploadRoutes } from "./modules/uploads/upload.route.js";
import { connectDB } from "./config/db.js";
import { requestLogger } from "./middlewares/requestLogger.js";
import { notFoundHandler } from "./middlewares/notFound.js";
import { aiRoutes } from "./routes/ai.routes.js";

const app = express();

// Vercel terminates TLS at its proxy; trust the first proxy hop so Secure
// cookies and request protocol detection work correctly.
app.set("trust proxy", 1);

const PRODUCTION_CLIENT_URL = "https://pixelmart-client-sandy.vercel.app";
const envOrigins = [env.clientUrl, env.frontendUrl]
  .flatMap((value) => value.split(","))
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const allowedOrigins = Array.from(
  new Set(
    [
      ...envOrigins,
      PRODUCTION_CLIENT_URL,
      env.nodeEnv === "production" ? undefined : "http://localhost:3000",
    ].filter((origin): origin is string => Boolean(origin))
  )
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

// 2b. Upload proxy route (uses route-specific 8mb JSON body limit)
app.use("/api/uploads", uploadRoutes);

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