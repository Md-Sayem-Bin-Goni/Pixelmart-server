# PixelMart Server

Modular Express + TypeScript + MongoDB Atlas backend for the PixelMart multi-vendor digital marketplace.

## Tech Stack
- **Runtime & Framework:** Node.js, Express, TypeScript
- **Database:** MongoDB Atlas (native driver + compound indexes)
- **Authentication:** Better Auth (MongoDB adapter, `role`, `isBlocked`, `sameSite: "none"`, `secure: true`)
- **Validation:** Zod
- **Deployment:** Vercel Serverless / Node

## Environment Variables
- `NODE_ENV`
- `PORT`
- `MONGODB_URI`
- `DB_NAME`
- `FRONTEND_URL`
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- Optional payment keys: `STRIPE_SECRET_KEY`, `SSLCOMMERZ_STORE_ID`

## Scripts
- `npm run dev` — Run with `tsx watch`
- `npx tsc --noEmit` — Strict TypeScript check
- `npm run seed` — Idempotent digital product seed

## Core Modules & Endpoints
- `GET /api/health` — Live DB ping & health check
- `/api/auth/*` — Better Auth session & OAuth endpoints
- `/api/users` — Profile & Admin user management (role, block/unblock, last-admin guard)
- `/api/seller-applications` — Seller onboarding & Admin approval (auto-promotes `user.role` to `seller`)
- `/api/products` — Search, filter, sort, pagination, featured/trending, seller CRUD, admin moderation, verified paid download guard
- `/api/orders` — Server-side pricing (10% platform commission / 90% seller payout), buyer orders, seller sales ledger, payment confirmation
- `/api/payments` — Payment initialization (`stripe`, `sslcommerz`, `demo`)
- `/api/reviews` — Verified buyer reviews with automatic `averageRating` & `reviewCount` recalculation
- `/api/analytics` — Admin revenue & moderation summary