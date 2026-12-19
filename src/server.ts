import app from "./app";
import { connectDB } from "./config/db";
import { env } from "./config/env";

async function startServer() {
  try {
    await connectDB();
    console.log("MongoDB connected successfully");

    app.listen(env.port, () => {
      console.log(`Server is running at http://localhost:${env.port}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

// Vercel-এ serverless হিসেবে চলার জন্য production-এ listen হবে না
if (process.env.NODE_ENV !== "production") {
  startServer();
}

export default app;