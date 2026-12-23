import { MongoClient, Db } from "mongodb";
import { env } from "./env.js";

let cachedClient: MongoClient | null = null;
let cachedDb: Db | null = null;

export async function connectDB(): Promise<Db> {
  if (cachedDb) {
    return cachedDb;
  }

  if (!cachedClient) {
    cachedClient = new MongoClient(env.mongodbUri);
    await cachedClient.connect();
  }

  cachedDb = cachedClient.db(env.dbName);
  return cachedDb;
}