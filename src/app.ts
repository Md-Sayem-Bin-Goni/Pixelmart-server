import express from "express";
import cors from "cors";
import { env } from "./config/env";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler";
import { sendResponse } from "./utils/apiResponse";

const app = express();

// Middlewares
app.use(
  cors({
    origin: [env.frontendUrl, "http://localhost:3000"],
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check route
app.get("/api/health", (_req, res) => {
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "PixelMart server is running smoothly!",
  });
});

// Root route
app.get("/", (_req, res) => {
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Welcome to PixelMart API",
  });
});

// 404 & Global Error Handlers (সবসময় সবার শেষে থাকবে)
app.use(notFoundHandler);
app.use(errorHandler);

export default app;