import { MongoClient, Db } from "mongodb";
import { env } from "./env.js";

const MONGO_OPTIONS = {
  serverSelectionTimeoutMS: 10000,
  connectTimeoutMS: 10000,
};

interface MongoGlobalCache {
  client?: MongoClient;
  db?: Db;
  connectionPromise?: Promise<{ client: MongoClient; db: Db }>;
}

const globalForMongo = globalThis as typeof globalThis & {
  __pixelmartMongoCache?: MongoGlobalCache;
};

// Persist the connection cache across warm serverless invocations.
const cache: MongoGlobalCache = (globalForMongo.__pixelmartMongoCache ??= {});

function getOrCreateClient(): MongoClient {
  if (!cache.client) {
    cache.client = new MongoClient(env.mongodbUri, MONGO_OPTIONS);
  }
  return cache.client;
}

export function getSharedDb(): Db {
  if (cache.db) return cache.db;
  return getOrCreateClient().db(env.dbName);
}

export async function getMongoConnection(): Promise<{
  client: MongoClient;
  db: Db;
}> {
  if (cache.client && cache.db) {
    return { client: cache.client, db: cache.db };
  }

  if (!cache.connectionPromise) {
    const client = getOrCreateClient();
    cache.connectionPromise = (async () => {
      try {
        await client.connect();
        const db = client.db(env.dbName);
        cache.client = client;
        cache.db = db;
        return { client, db };
      } catch (error) {
        // Clear failed client/topology references so the next request can
        // create a fresh client instead of reusing a closed topology.
        if (cache.client === client) {
          cache.client = undefined;
        }
        cache.db = undefined;
        cache.connectionPromise = undefined;
        try {
          await client.close();
        } catch {
          // Preserve the original connection error.
        }
        throw error;
      }
    })();
  }

  return cache.connectionPromise;
}

export async function connectDB(): Promise<Db> {
  const { db } = await getMongoConnection();
  return db;
}

export async function getMongoClient(): Promise<MongoClient> {
  const { client } = await getMongoConnection();
  return client;
}
