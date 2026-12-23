import dotenv from "dotenv";

dotenv.config();

function getEnv(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 5000),
  mongodbUri: getEnv("MONGODB_URI"),
  dbName: process.env.MONGODB_DB_NAME ?? "pixelmart",
  frontendUrl: stripTrailingSlash(process.env.FRONTEND_URL ?? "http://localhost:3000"),
  clientUrl: process.env.CLIENT_URL?.trim() ?? "",
  betterAuthSecret: getEnv("BETTER_AUTH_SECRET"),
  betterAuthUrl: stripTrailingSlash(process.env.BETTER_AUTH_URL ?? "http://localhost:5000"),
  googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() ?? "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "",
  sslcommerzStoreId: process.env.SSLCOMMERZ_STORE_ID?.trim() ?? "",
  sslcommerzStorePassword: process.env.SSLCOMMERZ_STORE_PASSWORD?.trim() ?? "",
  sslcommerzIsLive:
    (process.env.SSLCOMMERZ_IS_LIVE ?? "false").trim().toLowerCase() === "true",
  geminiApiKey:
    process.env.GEMINI_API_KEY?.trim() || process.env.AI_API_KEY?.trim() || "",
  aiModel: process.env.AI_MODEL?.trim() || "gemini-2.5-flash",
  imgbbApiKey: process.env.IMGBB_API_KEY?.trim() ?? "",
};