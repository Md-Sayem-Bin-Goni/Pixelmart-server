import app from "./app";
import { connectDB } from "./config/db";
import { env } from "./config/env";
import { ensureAllIndexes } from "./config/indexes";

async function startServer() {
  try {
    await connectDB();
    await ensureAllIndexes();
    console.log("MongoDB connected and indexes ensured");

    app.listen(env.port, () => {
      console.log(`PixelMart server running on port ${env.port}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

startServer();