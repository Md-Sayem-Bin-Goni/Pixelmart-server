import { pathToFileURL } from "url";
import app from "./app.js";
import { connectDB } from "./config/db.js";
import { env } from "./config/env.js";
import { ensureAllIndexes } from "./config/indexes.js";

export { app };
export default app;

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

const entryPath = process.argv[1];
const isDirectRun =
  typeof entryPath === "string" &&
  import.meta.url === pathToFileURL(entryPath).href;

if (isDirectRun) {
  void startServer();
}
