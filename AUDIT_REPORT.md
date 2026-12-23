# PixelMart Server — Repository Audit Report

> **Scope:** Read-only audit of `pixelmart-server` (Express 5 + MongoDB native driver + Better Auth + Zod 4 + TypeScript). No source code files were modified.

---

## 1. API Endpoints

Base routes mounted in `src/app.ts`. Auth middleware: `verifyAuth` (validates Better Auth session & rejects blocked users), `verifyAdmin` (`requireRole("admin")`), `verifySeller` (`requireRole("seller")`).

| Method | Full Path | Auth / Role Middleware | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Welcome message |
| `GET` | `/api/health` | Public | DB ping health check (`200` / `503`) |
| `ALL` | `/api/auth/{*splat}` | Better Auth handler | Sign-up, sign-in, OAuth, session, sign-out (mounted before `express.json()`) |
| `GET` | `/api/users/me` | `verifyAuth` | Get current user profile |
| `PATCH` | `/api/users/me` | `verifyAuth` | Update current user profile (`name`, `image`, `phone`, `bio`) |
| `GET` | `/api/users/admin/all` | `verifyAuth`, `verifyAdmin` | List all users (supports `search`, `role` query filters) |
| `PATCH` | `/api/users/admin/:id/role` | `verifyAuth`, `verifyAdmin` | Update user role (prevents demoting last active admin) |
| `PATCH` | `/api/users/admin/:id/block` | `verifyAuth`, `verifyAdmin` | Block/unblock user (prevents blocking last active admin) |
| `POST` | `/api/seller-applications` | `verifyAuth` | Submit seller application (blocks existing sellers/admins & duplicate pending) |
| `GET` | `/api/seller-applications/me` | `verifyAuth` | Get current user's latest seller application |
| `GET` | `/api/seller-applications/admin/all` | `verifyAuth`, `verifyAdmin` | List all seller applications (optional `status` filter) |
| `PATCH` | `/api/seller-applications/admin/:id/review` | `verifyAuth`, `verifyAdmin` | Approve/reject application (auto-promotes user to `seller` on approval) |
| `GET` | `/api/products` | Public | List/search/filter/sort/paginate approved products |
| `GET` | `/api/products/featured` | Public | Get featured products (limit 6) |
| `GET` | `/api/products/trending` | Public | Get trending products (limit 8) |
| `GET` | `/api/products/:idOrSlug` | Public | Get single product details by ObjectId or slug |
| `GET` | `/api/products/:id/download` | `verifyAuth` | Purchase-guarded product download (stream/redirect/receipt or JSON with `?format=json`) |
| `POST` | `/api/products/seller` | `verifyAuth`, `verifySeller` | Create new product (starts as `pending`) |
| `GET` | `/api/products/seller/mine` | `verifyAuth`, `verifySeller` | List seller's own products |
| `PATCH` | `/api/products/seller/:id` | `verifyAuth`, `verifySeller` | Update own product (major edits revert `approved` → `pending`) |
| `DELETE` | `/api/products/seller/:id` | `verifyAuth`, `verifySeller` | Delete own product |
| `GET` | `/api/products/admin/all` | `verifyAuth`, `verifyAdmin` | List all products for admin moderation |
| `PATCH` | `/api/products/admin/:id/status` | `verifyAuth`, `verifyAdmin` | Approve, reject (requires reason), or archive product |
| `DELETE` | `/api/products/admin/:id` | `verifyAuth`, `verifyAdmin` | Admin delete product |
| `POST` | `/api/orders` | `verifyAuth` | Create order with server-verified pricing & 10% platform commission |
| `GET` | `/api/orders/mine` | `verifyAuth` | List buyer's orders |
| `GET` | `/api/orders/seller/sales` | `verifyAuth`, `verifySeller` | Seller revenue/earnings summary & line items from paid orders |
| `GET` | `/api/orders/:id/download` | `verifyAuth` | Authorized download for single-item order (or `?productId=`) |
| `GET` | `/api/orders/:id/download/:productId` | `verifyAuth` | Authorized download for specific item in an order |
| `POST` | `/api/orders/:id/confirm-payment` | `verifyAuth` | Mark buyer's own order as `paid` and increment `totalSales` |
| `POST` | `/api/payments/init` | `verifyAuth` | Initialize SSLCommerz payment session (alias) |
| `POST` | `/api/payments/sslcommerz/init` | `verifyAuth` | Initialize SSLCommerz payment session |
| `GET`/`POST` | `/api/payments/sslcommerz/success` | Public (gateway callback) | Validate `val_id` with SSLCommerz, mark paid, redirect `303` to frontend |
| `GET`/`POST` | `/api/payments/sslcommerz/fail` | Public (gateway callback) | Mark order `failed`, redirect `303` to frontend |
| `GET`/`POST` | `/api/payments/sslcommerz/cancel` | Public (gateway callback) | Mark order `cancelled`, redirect `303` to frontend |
| `POST` | `/api/payments/sslcommerz/ipn` | Public (gateway IPN) | Validate IPN `val_id`, mark paid, return JSON (`200` / `400`) |
| `GET` | `/api/reviews/:productId` | Public | List reviews for a product |
| `POST` | `/api/reviews/:productId` | `verifyAuth` | Create/update review (requires verified paid order; recalculates rating stats) |
| `GET` | `/api/analytics/admin` | `verifyAuth`, `verifyAdmin` | Admin counts, gross revenue, platform commission, seller payouts, recent 8 orders |
| `POST` | `/api/ai/recommendations` | Public | AI-powered (or keyword fallback) product recommendations |

---

## 2. Database Models / Collections

Uses the native MongoDB driver (`mongodb` v7.10.1) with a global serverless connection cache in `src/config/db.ts`. Indexes are defined in `src/config/indexes.ts` and `src/modules/products/product.indexes.ts`.

| Collection | Key Fields | Indexes |
| :--- | :--- | :--- |
| **`user`** (managed by Better Auth) | `id`/`_id`, `name`, `email`, `image`, `role` (`"buyer"` default, `input: false`), `isBlocked` (`false` default, `input: false`), `phone`, `bio`, `storeName` (set on seller approval), `createdAt`, `updatedAt` | Managed by Better Auth adapter |
| **`products`** (`src/modules/products/product.model.ts`) | `_id`, `name`, `slug`, `category`, `shortDescription`, `fullDescription`, `thumbnailUrl`, `previewImages[]`, `fileStorageKey` (private), `fileType`, `fileSize`, `price`, `discountPrice`, `tags[]`, `sellerId`, `sellerName`, `status` (`pending`\|`approved`\|`rejected`\|`archived`), `rejectionReason`, `totalSales`, `averageRating`, `reviewCount`, `createdAt`, `updatedAt` | `(status, category, price)`, `(status, totalSales: -1)`, `(status, createdAt: -1)`, `(sellerId, status)`, text index on `(name, shortDescription, tags)` |
| **`orders`** (`src/modules/orders/order.model.ts`) | `_id`, `orderNumber`, `buyerId`, `buyerName`, `buyerEmail`, `items[]` (`productId`, `productName`, `thumbnailUrl`, `fileType`, `sellerId`, `sellerName`, `unitPrice`, `quantity`, `lineTotal`, `platformFee`, `sellerNetAmount`), `subtotal`, `platformCommissionTotal` (10%), `sellerPayoutTotal` (90%), `currency` (`USD`\|`BDT`), `paymentGateway` (`"sslcommerz"`), `paymentStatus` (`pending`\|`paid`\|`failed`\|`cancelled`\|`refunded`), `paymentReference`, `paidAt`, `createdAt`, `updatedAt` | `(buyerId, createdAt: -1)`, `(paymentStatus, "items.sellerId")`, unique `(orderNumber)` |
| **`reviews`** (`src/modules/reviews/review.model.ts`) | `_id`, `productId`, `userId`, `userName`, `rating` (1–5), `comment`, `createdAt`, `updatedAt` | Unique `(productId, userId)` |
| **`sellerApplications`** (`src/modules/sellerApplications/sellerApp.service.ts`) | `_id`, `userId`, `userEmail`, `userName`, `storeName`, `storeDescription`, `portfolioUrl`, `specialty`, `status` (`pending`\|`approved`\|`rejected`), `reviewNote`, `reviewedBy`, `reviewedAt`, `createdAt`, `updatedAt` | `(userId, createdAt: -1)` |
| **`carts`** (referenced only) | Queried via `db.collection("carts").deleteMany({ userId })` in `src/modules/payments/payment.service.ts` when `value_b === "cart"`. **No cart API routes/model exist in this server.** | None |
| **Wishlist** | **Not present** in this repository. | — |

---

## 3. Payment Integration (SSLCommerz)

Implemented in `src/modules/payments/payment.route.ts`, `src/modules/payments/payment.controller.ts`, and `src/modules/payments/payment.service.ts`.

- **Gateway URL:** `https://securepay.sslcommerz.com` (live) or `https://sandbox.sslcommerz.com` (sandbox), controlled by `SSLCOMMERZ_IS_LIVE`.
- **Init Flow (`POST /api/payments/init` or `/api/payments/sslcommerz/init`):**
  1. Accepts existing `orderId` (verifies ownership & not already paid) **or** creates a new order from `productId` / `items[]` (default currency `BDT`, gateway `sslcommerz`).
  2. Generates `sessionRef = SSLCOMMERZ_${order.orderNumber}_${Date.now()}`, stores it as `paymentReference`, sets `paymentStatus: "pending"`.
  3. Posts form-urlencoded payload to `${baseUrl}/gwprocess/v4/api.php` with callback URLs derived from `BETTER_AUTH_URL` / request origin / `env.betterAuthUrl`, passing `value_a = order._id` and `value_b = "cart" | "direct"`.
  4. Returns `gatewayPageURL`, `orderId`, `orderNumber`, `amount`, `currency`, `mode`, `sessionReference`.
- **Success / IPN Flow:**
  - `GET/POST /api/payments/sslcommerz/success` and `POST /api/payments/sslcommerz/ipn` extract `value_a`/`orderId`, `tran_id`, `val_id`, `value_b`.
  - If already `paid`, returns validated immediately (idempotent).
  - Calls `${baseUrl}/validator/api/validationserverAPI.php` with `val_id`, `store_id`, `store_passwd`; checks `status === "VALID" || status === "VALIDATED"`.
  - On success: calls `confirmOrderPayment()` (sets `paymentStatus: "paid"`, `paidAt`, `paymentReference`, increments `products.totalSales`), clears `carts` collection for `buyerId` if `value_b === "cart"`.
  - On failure/missing `val_id`: marks order `failed`.
  - Browser callbacks redirect `303` to `${FRONTEND_URL}/payment/{success|failed|cancelled}?orderId=...&tran_id=...`. IPN returns JSON.
- **Fail / Cancel Flow:** Marks non-paid orders as `failed` or `cancelled` and redirects `303` to frontend.
- **Download Authorization:**
  - `GET /api/orders/:id/download(/:productId)` (`src/modules/orders/order.service.ts`): verifies `order.buyerId === requester.id || requester.role === "admin"` and `paymentStatus === "paid" || "completed"`.
  - `GET /api/products/:id/download` (`src/modules/products/product.service.ts`): verifies a paid order exists for `(buyerId, paymentStatus: "paid", items.productId)`.
  - Delivery (`src/utils/fileDownload.ts`): returns JSON metadata if `?format=json`, otherwise streams local file (with path-traversal check), `302`-redirects to remote URL, or generates a downloadable `.txt` license receipt for demo/seeded products.

> [!NOTE]
> `POST /api/orders/:id/confirm-payment` is exposed to any authenticated buyer for their own order without requiring an SSLCommerz `val_id` validation check—worth keeping in mind for production hardening.

---

## 4. AI Endpoint

- **Route:** `POST /api/ai/recommendations` (public, no auth middleware) — `src/routes/ai.routes.ts`, `src/controllers/ai.controller.ts`.
- **Request Validation (Zod):** `{ query: string (2–300 chars), category?: string, limit?: int 1–8 (default 4) }`.
- **Provider & Model:** Google Gemini REST API (`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`), 10s timeout, JSON response mode (`responseMimeType: "application/json"`).
  - **API Key env var:** `GEMINI_API_KEY` (falls back to `AI_API_KEY`).
  - **Model env var:** `AI_MODEL` (defaults to `gemini-2.5-flash`).
- **Fallback Behavior (`provider: "fallback"`):**
  1. **Conversational replies:** Greetings, thanks, marketplace/license info, and generic non-product questions return a canned `reply` with `recommendations: []` without calling Gemini.
  2. **Empty catalog:** Returns `recommendations: []` with an availability message.
  3. **Missing API key:** Runs local weighted token-scoring (`title` 4, `tags` 3, `category` 2, `fileType` 1, `sellerName` 1; +2 bonus for exact category match).
  4. **AI error / timeout / invalid JSON / zero valid IDs:** Catches error and falls back to the same local keyword scorer. If no keyword matches score > 0, returns top-rated catalog items with note `"Showing closest catalog assets for your prompt."`.

---

## 5. Auth & Security Setup

- **Better Auth** (`src/config/auth.ts`):
  - Adapter: `mongodbAdapter` wrapped in a dynamic `Proxy` over the cached shared `Db` so failed connections reconnect on retry.
  - Email/Password: enabled (`requireEmailVerification: false`).
  - Google OAuth: conditionally enabled when both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are non-empty.
  - Custom user fields: `role` (default `"buyer"`, `input: false`), `isBlocked` (default `false`, `input: false`), `phone`, `bio`.
  - Trusted origins: deduplicated `[env.frontendUrl, "https://pixelmart-client-sandy.vercel.app", dev-only "http://localhost:3000"]`.
- **Cookies & Proxy:**
  - `app.set("trust proxy", 1)` for TLS termination behind Vercel.
  - `defaultCookieAttributes`: `httpOnly: true`, `path: "/"`, `sameSite: isProd ? "none" : "lax"`, `secure: isProd`.
- **CORS** (`src/app.ts`):
  - Mounted first, `credentials: true`, `allowedHeaders: ["Content-Type", "Authorization"]`.
  - `origin`: same allowlist as Better Auth `trustedOrigins`.
- **Validation (Zod v4):**
  - Schemas defined in `*.validation.ts` for users, seller applications, products, orders, reviews, plus inline schema in `src/controllers/ai.controller.ts`.
  - Note: `src/modules/payments/payment.controller.ts` does manual `typeof` checks instead of Zod.
- **Error Handling & 404:**
  - `notFoundHandler` imported from `src/middlewares/notFound.ts` (returns `404` JSON with method & URL).
  - Global `errorHandler` in `src/middlewares/errorHandler.ts` uses `AppError(statusCode, message)`, defaults to `500`, and includes `stack` only when `NODE_ENV === "development"`.
  - Async handlers wrapped in `catchAsync`.
- **Other Middleware:** `requestLogger` (logs timestamp, method, URL, status code, duration); `verifyOwnership` exists in `src/middlewares/verifyOwnership.ts` (available helper; services also enforce ownership directly).

---

## 6. Environment Variable Names Used in Code

*(Names only — no secret values included.)*

- `NODE_ENV` (optional, default `"development"`)
- `PORT` (optional, default `5000`)
- `MONGODB_URI` (**required**)
- `MONGODB_DB_NAME` (optional, default `"pixelmart"`)
- `FRONTEND_URL` (optional, default `"http://localhost:3000"`)
- `BETTER_AUTH_SECRET` (**required**)
- `BETTER_AUTH_URL` (optional, default `"http://localhost:5000"`)
- `GOOGLE_CLIENT_ID` (optional; enables Google OAuth with secret)
- `GOOGLE_CLIENT_SECRET` (optional; enables Google OAuth with client ID)
- `SSLCOMMERZ_STORE_ID` (required at payment init/validation time)
- `SSLCOMMERZ_STORE_PASSWORD` (required at payment init/validation time)
- `SSLCOMMERZ_IS_LIVE` (optional, default `"false"`)
- `GEMINI_API_KEY` (optional; enables Gemini AI recommendations)
- `AI_API_KEY` (optional; fallback alias for `GEMINI_API_KEY`)
- `AI_MODEL` (optional, default `"gemini-2.5-flash"`)

---

## 7. Git History

- **Total commit count:** `32`
- **Last 5 commits (`git log --oneline -n 5`):**
  ```text
  e5a2a2b fix(db,auth): cache MongoDB client for Vercel serverless and prevent topology closed errors
  b4adace fix(auth): resolve state_mismatch with trust proxy and SameSite=None cookies
  206932a fix(server): resolve ERR_REQUIRE_ESM for better-auth on Vercel
  15b2476 fix(orders): stream downloadable attachment from order download endpoint
  a408c50 feat(payments): enforce SSLCommerz-only flow with instant Buy Now and success redirect
  ```
