import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import type { Db } from "mongodb";
import { connectDB, getSharedDb } from "./db.js";
import { env } from "./env.js";

// Resolve the shared Db dynamically so a failed/closed connection is replaced
// by the next successful reconnect instead of reusing a stale topology.
const sharedDb = new Proxy({} as Db, {
  get(_target, prop) {
    const db = getSharedDb();
    const value = Reflect.get(db, prop, db);
    return typeof value === "function" ? value.bind(db) : value;
  },
});

const database = (
  options: Parameters<ReturnType<typeof mongodbAdapter>>[0]
) => {
  const adapter = mongodbAdapter(sharedDb)(options);
  return new Proxy(adapter, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== "function") return value;
      return async (...args: unknown[]) => {
        // Ensure the shared MongoDB connection is established before running
        // any Better Auth query (and reconnect if a prior attempt failed).
        await connectDB();
        return (value as (...methodArgs: unknown[]) => unknown).apply(
          target,
          args
        );
      };
    },
  });
};

const isProd = env.nodeEnv === "production";
const PRODUCTION_CLIENT_URL = "https://pixelmart-client-sandy.vercel.app";
const trustedOrigins = Array.from(
  new Set(
    [
      env.frontendUrl,
      PRODUCTION_CLIENT_URL,
      isProd ? undefined : "http://localhost:3000",
    ].filter((origin): origin is string => Boolean(origin))
  )
);

export const auth = betterAuth({
  database,
  secret: env.betterAuthSecret,
  baseURL: env.betterAuthUrl,
  trustedOrigins,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  ...(env.googleClientId && env.googleClientSecret
    ? {
        socialProviders: {
          google: {
            clientId: env.googleClientId,
            clientSecret: env.googleClientSecret,
          },
        },
      }
    : {}),
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "buyer",
        input: false, // ইউজার নিজে role পাঠাতে বা বদলাতে পারবে না
      },
      isBlocked: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
      phone: {
        type: "string",
        required: false,
      },
      bio: {
        type: "string",
        required: false,
      },
    },
  },
  advanced: {
    defaultCookieAttributes: {
      sameSite: isProd ? "none" : "lax",
      secure: isProd,
      httpOnly: true,
      path: "/",
    },
  },
});