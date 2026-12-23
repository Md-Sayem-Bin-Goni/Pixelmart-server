# PixelMart Server

Modular **Express + TypeScript + MongoDB Atlas** backend for **PixelMart**, a multi-vendor digital marketplace where creators sell UI kits, code templates, icon packs, fonts, and 3D assets.

## Overview

The API owns authentication, role-based authorization, product catalogs, seller onboarding, server-verified pricing, order processing, SSLCommerz payments, verified-buyer reviews, image uploads, and AI-powered product recommendations. The companion Next.js client lives in `pixelmart-client`.

## Features

- **Authentication:** Better Auth email/password accounts, optional Google OAuth, HttpOnly cookie sessions, automatic `buyer` role assignment, and account blocking.
- **Role-Based Access Control:** `buyer`, `seller`, and `admin` roles enforced on every protected Express route via reusable middleware.
- **Product Catalog:** Search, category/file-type/price filters, sorting, featured/trending lists, and server-side pagination (`page`, `limit`, `total`, `totalPages`).
- **Seller Studio APIs:** Seller product CRUD, sales/earnings ledger with a 10% platform fee and 90% seller payout, and seller application workflow.
- **Admin Moderation:** User role/block management (with last-admin protection), seller application review, product approval/rejection, review moderation, and platform analytics.
- **Orders & SSLCommerz Payments:** Server-side pricing, buyer-only checkout, SSLCommerz hosted checkout initialization, validated success/fail/cancel callbacks, and IPN handling.
- **Reviews:** Verified-buyer reviews with automatic `averageRating` and `reviewCount` recalculation.
- **Image Uploads:** Rate-limited upload proxy that validates and forwards JPEG/PNG/WEBP images to imgbb using a server-only API key.
- **AI Recommendations:** Gemini-powered semantic ranking with a deterministic keyword/top-rated fallback so recommendations still work when the provider is unavailable.
- **Health Check:** Live MongoDB ping endpoint.

## Tech Stack

- **Runtime & Framework:** Node.js, Express 5, TypeScript (ESM)
- **Database:** MongoDB Atlas using the official native driver with compound indexes
- **Authentication:** Better Auth 1.7 with MongoDB adapter
- **Validation:** Zod
- **Config & Tooling:** `dotenv`, `tsx`, `tsc`
- **Deployment:** Vercel Serverless / Node

## Environment Variables

All supported variable **names** are documented in [`.env.example`](.env.example). Copy it to `.env` and fill in real values locally or in your deployment provider; never commit `.env`.

Server-only variables include `MONGODB_URI`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_SECRET`, `SSLCOMMERZ_STORE_PASSWORD`, `GEMINI_API_KEY` / `AI_API_KEY`, and `IMGBB_API_KEY`. None of these are prefixed with `NEXT_PUBLIC_` and none should be exposed to the browser.

## Local Setup

### Prerequisites

- Node.js 20+
- npm
- A MongoDB Atlas database (or local MongoDB connection string)

### Steps

```bash
cd pixelmart-server
cp .env.example .env
# Fill in the required values listed in .env.example
npm install
npm run seed
npm run dev
```

The API runs at `http://localhost:5000` by default. Verify it with:

```bash
curl http://localhost:5000/api/health
```

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the API in watch mode with `tsx` |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled production server |
| `npm run seed` | Idempotent seed of digital products |
| `npx tsc --noEmit` | Strict TypeScript check |

Configure the client's `NEXT_PUBLIC_API_URL` to point at this server and include the client origin in `FRONTEND_URL` so CORS and Better Auth trusted origins allow credentialed requests.

## Authentication & Session/JWT Verification

PixelMart uses **Better Auth** on the Express server as the single source of truth for identity. Better Auth issues **HttpOnly signed session cookies** backed by MongoDB sessions; the browser never stores credentials or raw tokens in JavaScript-accessible storage. In production the cookies use `Secure` + `SameSite=None` (required for the cross-site Vercel client/server deployment), while local development uses `SameSite=Lax`. CORS is restricted to the configured allowed origins with `credentials: true`.

### Request Verification Flow

1. The client sends `credentials: "include"` on every auth and API request.
2. `verifyAuth` reads the request headers through `fromNodeHeaders(req.headers)` and calls `auth.api.getSession(...)`.
3. Missing or invalid sessions return **401** (`Unauthorized` / `Invalid or expired session`).
4. Blocked accounts (`user.isBlocked === true`) return **403** (`Forbidden: Your account has been blocked by Admin`).
5. On success, `req.user` is populated with `{ id, name, email, role, isBlocked, image }` for downstream handlers.

### Role-Based Access Control

Roles are stored on the Better Auth user document (`role`: `buyer` | `seller` | `admin`, default `buyer`). The `role` and `isBlocked` fields are configured with `input: false`, so users cannot self-assign or escalate their role through sign-up/profile payloads. Seller applications are reviewed by an admin, and approval promotes the account to `seller`; role changes and blocking are admin-only.

| Guard | Purpose |
| --- | --- |
| `verifyAuth` | Requires a valid, unblocked Better Auth session; populates `req.user`. |
| `requireRole(...roles)` / `verifyAdmin` / `verifySeller` | Requires `req.user.role` to be in the allowed list; otherwise **403**. |
| `verifyBuyerPurchase` | Strictly limits ordering and payment initialization to `buyer` accounts (sellers/admins cannot place orders). |
| `verifyOwnership` / service checks | Confirms the caller owns the order, review, product, or resource; admins may be allowed where intended. |

**Protected route matrix:**

- **Public:** `GET /api/health`, public product/catalog reads, public product reviews, `POST /api/uploads/image` (registration upload with validation and rate limiting), `POST /api/ai/recommendations`, and SSLCommerz callbacks.
- **Any authenticated, unblocked user:** `/api/users/me`, buyer orders list/receipt, order downloads (ownership checked), `/api/reviews/mine`, review create/update/delete, seller application submission/status.
- **Buyer only (`verifyBuyerPurchase`):** `POST /api/orders`, `POST /api/payments/init`, `POST /api/payments/sslcommerz/init`.
- **Seller (`verifySeller`, with ownership checks):** seller product CRUD, `/api/orders/seller/sales`, `/api/reviews/seller/mine`.
- **Admin (`verifyAdmin`):** user management, seller application review, product moderation, review moderation list, and `/api/analytics/admin`.

Client-side route guards are only a UX convenience; every privileged action is re-verified against the Better Auth session and role on the Express API.

## Key API Endpoints

All responses follow `{ success, message, data, meta? }`; errors return an appropriate HTTP status with `{ success: false, message }`.

### Auth & Users

| Method & Path | Access | Description |
| --- | --- | --- |
| `ALL /api/auth/*` | Public | Better Auth handler: email/password sign-up/sign-in/sign-out, session lookup, Google OAuth callbacks. |
| `GET /api/users/me` | Authenticated | Current user profile, role, and block status. |
| `PATCH /api/users/me` | Authenticated | Update name, phone, bio, image, etc. |
| `GET /api/users/admin/all` | Admin | Paginated user list (`search`, `role`, `page`, `limit`). |
| `PATCH /api/users/admin/:id/role` | Admin | Change a user's role (last-admin guard). |
| `PATCH /api/users/admin/:id/block` | Admin | Block or unblock a user (last-admin guard). |
| `POST /api/seller-applications` | Authenticated | Submit a seller application. |
| `GET /api/seller-applications/me` | Authenticated | View own application status. |
| `GET /api/seller-applications/admin/all` | Admin | List applications (`status` filter). |
| `PATCH /api/seller-applications/admin/:id/review` | Admin | Approve (promotes user to `seller`) or reject. |

### Products & Pagination

| Method & Path | Access | Description |
| --- | --- | --- |
| `GET /api/products` | Public | Search/filter/sort/paginate approved products. Query: `search`, `category`, `fileType`, `minPrice`, `maxPrice`, `minRating`, `sort` (`newest`, `popular`, `price_asc`, `price_desc`), `page`, `limit`. Returns `data` + `meta: { page, limit, total, totalPages }`. |
| `GET /api/products/featured` | Public | Featured approved products. |
| `GET /api/products/trending` | Public | Trending approved products. |
| `GET /api/products/:idOrSlug` | Public | Product details by ID or slug. |
| `POST /api/products/seller` | Seller | Create a product (submitted for admin approval). |
| `GET /api/products/seller/mine` | Seller | List the authenticated seller's products. |
| `PATCH /api/products/seller/:id` | Seller | Update an owned product. |
| `DELETE /api/products/seller/:id` | Seller | Delete an owned product. |
| `GET /api/products/admin/all` | Admin | List all products (`status` filter). |
| `PATCH /api/products/admin/:id/status` | Admin | Approve/reject a product with optional rejection reason. |
| `DELETE /api/products/admin/:id` | Admin | Remove any product. |
| `GET /api/products/:id/download` | Authenticated | Verified paid-purchase download guard. |

### Orders & SSLCommerz

| Method & Path | Access | Description |
| --- | --- | --- |
| `POST /api/orders` | Buyer | Create an order with server-verified pricing and 10%/90% split. |
| `GET /api/orders/mine` | Authenticated | Buyer order history (`page`, `limit`, returns `meta`). |
| `GET /api/orders/seller/sales` | Seller | Seller sales ledger and earnings summary. |
| `GET /api/orders/:id` | Owner/Admin | Order receipt details. |
| `GET /api/orders/:id/download` / `/:id/download/:productId` | Owner/Admin | Authorized file download or license receipt. |
| `POST /api/orders/:id/confirm-payment` | Authenticated | Confirm payment for an owned order. |
| `POST /api/payments/init` / `POST /api/payments/sslcommerz/init` | Buyer | Create/initialize an SSLCommerz hosted checkout session and return `gatewayPageURL`. |
| `GET|POST /api/payments/sslcommerz/success` | Callback | Validates the transaction with SSLCommerz, marks the order paid, and redirects to the client `/payment/success`. |
| `GET|POST /api/payments/sslcommerz/fail` / `cancel` | Callback | Marks payment failed/cancelled and redirects to the matching client status page. |
| `POST /api/payments/sslcommerz/ipn` | Callback | Handles SSLCommerz IPN notifications. |

### Reviews

| Method & Path | Access | Description |
| --- | --- | --- |
| `GET /api/reviews/:productId` | Public | List reviews for a product. |
| `POST /api/reviews/:productId` | Authenticated verified buyer | Create or update a 1–5 star review and recalculate product rating. |
| `GET /api/reviews/mine` | Authenticated | List the current user's reviews. |
| `PATCH /api/reviews/:reviewId` | Owner/Admin | Edit a review. |
| `DELETE /api/reviews/:reviewId` | Owner/Admin | Delete a review (admin deletion requires a reason). |
| `GET /api/reviews/seller/mine` | Seller | Reviews for the seller's products (`productId`, `rating` filters). |
| `GET /api/reviews/admin/all` | Admin | All reviews for moderation. |

### Uploads

| Method & Path | Access | Description |
| --- | --- | --- |
| `POST /api/uploads/image` | Public (rate-limited) | Accepts `multipart/form-data` (`image` or `file`) or JSON base64 (`image`/`file`/`base64`). Validates JPEG/PNG/WEBP up to 5 MB, limits requests per IP, and uploads to imgbb using the server-only `IMGBB_API_KEY`. Returns the hosted image URL. Used during registration with a direct-URL fallback in the client. |

### AI Recommendations

| Method & Path | Access | Description |
| --- | --- | --- |
| `POST /api/ai/recommendations` | Public | Body `{ query, category?, limit? }` (`query` 2–300 chars, `limit` 1–8, default 4). Uses Gemini when `GEMINI_API_KEY` (or `AI_API_KEY`) is configured, otherwise keyword/top-rated fallback. Returns `{ reply, recommendations, summary, provider: "gemini" | "fallback" }`. |

### Analytics & Health

| Method & Path | Access | Description |
| --- | --- | --- |
| `GET /api/analytics/admin` | Admin | Revenue, orders, users, and moderation summary. |
| `GET /api/health` | Public | Live MongoDB ping and service health. |
