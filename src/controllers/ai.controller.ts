import { Request, Response } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { connectDB } from "../config/db.js";
import { AppError } from "../middlewares/errorHandler.js";
import { ProductDoc } from "../modules/products/product.model.js";
import { catchAsync } from "../utils/catchAsync.js";

const recommendationRequestSchema = z.object({
  query: z.string().trim().min(2).max(300),
  category: z.string().optional(),
  limit: z.number().int().min(1).max(8).default(4),
});

type CatalogProduct = ProductDoc & { _id: ObjectId; id?: string };
type Recommendation = { productId: string; reason: string };

const CLOSEST_CATALOG_NOTE = "Showing closest catalog assets for your prompt.";
const GEMINI_TIMEOUT_MS = 15000;
const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";

const CATALOG_PROJECTION = {
  _id: 1,
  id: 1,
  name: 1,
  slug: 1,
  category: 1,
  price: 1,
  discountPrice: 1,
  thumbnailUrl: 1,
  sellerName: 1,
  averageRating: 1,
  tags: 1,
  fileType: 1,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function extractResponseText(payload: unknown): string | undefined {
  if (!isRecord(payload) || !Array.isArray(payload.candidates)) return undefined;
  const firstCandidate = payload.candidates[0];
  if (!isRecord(firstCandidate) || !isRecord(firstCandidate.content)) return undefined;
  const parts = firstCandidate.content.parts;
  if (!Array.isArray(parts)) return undefined;

  return parts
    .map((part) => (isRecord(part) && typeof part.text === "string" ? part.text : ""))
    .join("");
}

type GeminiFailureCode =
  | "timeout"
  | "network"
  | "http"
  | "invalid_json"
  | "invalid_response";

class GeminiError extends Error {
  code: GeminiFailureCode;
  upstreamStatus?: number;

  constructor(
    code: GeminiFailureCode,
    message: string,
    upstreamStatus?: number
  ) {
    super(message);
    this.name = "GeminiError";
    this.code = code;
    this.upstreamStatus = upstreamStatus;
  }
}

function stripMarkdownCodeFences(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function parseRecommendationResponse(text: string): {
  recommendations: Recommendation[];
  summary: string;
} | null {
  const jsonText = stripMarkdownCodeFences(text);

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return null;
  }

  if (
    !isRecord(parsed) ||
    !Array.isArray(parsed.recommendations) ||
    typeof parsed.summary !== "string"
  ) {
    return null;
  }

  const recommendations = parsed.recommendations.filter(
    (item): item is Recommendation =>
      isRecord(item) &&
      typeof item.productId === "string" &&
      typeof item.reason === "string"
  );

  if (recommendations.length !== parsed.recommendations.length) return null;
  return { recommendations, summary: parsed.summary };
}

function buildProductLookup(products: CatalogProduct[]): Map<string, CatalogProduct> {
  const lookup = new Map<string, CatalogProduct>();
  for (const product of products) {
    const objectIdKey = product._id.toString().trim().toLowerCase();
    if (objectIdKey) lookup.set(objectIdKey, product);

    if (typeof product.id === "string" && product.id.trim()) {
      lookup.set(product.id.trim().toLowerCase(), product);
    }

    if (typeof product.slug === "string" && product.slug.trim()) {
      lookup.set(product.slug.trim().toLowerCase(), product);
    }
  }
  return lookup;
}

function resolveProduct(
  lookup: Map<string, CatalogProduct>,
  candidateId: string
): CatalogProduct | undefined {
  return lookup.get(candidateId.trim().toLowerCase());
}

function redactSecret(value: string, secret: string): string {
  return secret ? value.replaceAll(secret, "[redacted]") : value;
}

type GeminiCatalogItem = {
  productId: string;
  id: string;
  slug: string;
  title: string;
  category: string;
  price: number;
  discountPrice: number | null;
  sellerName: string;
  rating: number;
  tags: string[];
  fileType: string;
};

async function requestGeminiRecommendations(
  query: string,
  catalog: GeminiCatalogItem[],
  lookup: Map<string, CatalogProduct>,
  limit: number,
  apiKey: string,
  model: string
): Promise<{ recommendations: Recommendation[]; summary: string }> {
  const prompt = [
    "Recommend products from this catalog for the user's request.",
    `Return JSON only with this shape: {"recommendations":[{"productId":"catalog productId","reason":"brief reason"}],"summary":"brief summary"}.`,
    `Return at most ${limit} recommendations and only use productIds from the catalog.`,
    `User request: ${query}`,
    `Catalog: ${JSON.stringify(catalog)}`,
  ].join("\n");

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  let response: globalThis.Response;
  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      }
    );
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Network error";
    const isTimeout =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    throw new GeminiError(
      isTimeout ? "timeout" : "network",
      isTimeout
        ? `Gemini request timed out after ${GEMINI_TIMEOUT_MS}ms: ${errorMessage}`
        : `Gemini request failed: ${errorMessage}`
    );
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    throw new GeminiError(
      "http",
      `Gemini provider returned HTTP ${response.status}${
        errorBody ? `: ${errorBody.slice(0, 300)}` : ""
      }`,
      response.status
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "JSON parse failed";
    throw new GeminiError(
      "invalid_json",
      `Gemini provider returned a non-JSON HTTP response: ${errorMessage}`
    );
  }

  const text = extractResponseText(payload);
  if (!text) {
    throw new GeminiError(
      "invalid_response",
      "Gemini provider response contained no candidate text"
    );
  }

  const result = parseRecommendationResponse(text);
  if (!result) {
    throw new GeminiError(
      "invalid_json",
      "Gemini provider returned invalid JSON for recommendations"
    );
  }

  const recommendations = result.recommendations
    .filter((item) => Boolean(resolveProduct(lookup, item.productId)))
    .slice(0, limit);

  return { recommendations, summary: result.summary };
}

async function getAiRecommendations(
  query: string,
  products: CatalogProduct[],
  lookup: Map<string, CatalogProduct>,
  limit: number,
  apiKey: string,
  model: string
): Promise<{ recommendations: Recommendation[]; summary: string }> {
  const catalog: GeminiCatalogItem[] = products.map((product) => ({
    productId: product._id.toString(),
    id: product.id ?? product._id.toString(),
    slug: product.slug,
    title: product.name,
    category: product.category,
    price: product.price,
    discountPrice: product.discountPrice ?? null,
    sellerName: product.sellerName,
    rating: product.averageRating,
    tags: product.tags ?? [],
    fileType: product.fileType ?? "",
  }));

  try {
    return await requestGeminiRecommendations(
      query,
      catalog,
      lookup,
      limit,
      apiKey,
      model
    );
  } catch (error) {
    const canRetryWithDefaultModel =
      model !== GEMINI_DEFAULT_MODEL &&
      error instanceof GeminiError &&
      error.code === "http" &&
      error.upstreamStatus === 404;

    if (!canRetryWithDefaultModel) throw error;

    const failureMessage = redactSecret(
      error instanceof Error ? error.message : "Unknown Gemini error",
      apiKey
    );
    console.error(
      "[AI recommendations] Gemini model returned 404; retrying with default model",
      {
        status: error.upstreamStatus ?? null,
        errorMessage: failureMessage,
        model,
        fallbackModel: GEMINI_DEFAULT_MODEL,
        query,
      }
    );

    return requestGeminiRecommendations(
      query,
      catalog,
      lookup,
      limit,
      apiKey,
      GEMINI_DEFAULT_MODEL
    );
  }
}

function tokenize(value: string): string[] {
  return value.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function scoreFieldTokens(queryToken: string, fieldTokens: string[], weight: number): number {
  if (fieldTokens.includes(queryToken)) return weight;
  if (
    queryToken.length >= 3 &&
    fieldTokens.some((token) => token.includes(queryToken) || queryToken.includes(token))
  ) {
    return Math.ceil(weight / 2);
  }
  return 0;
}

function getFallbackRecommendations(
  query: string,
  products: CatalogProduct[],
  limit: number,
  category?: string
): { recommendations: Recommendation[]; usedClosestFallback: boolean } {
  const spaceSplitTokens = query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .flatMap(tokenize);
  const queryTokens = [...new Set(spaceSplitTokens)];

  const scored = products
    .map((product, index) => {
      const titleTokens = tokenize(product.name ?? "");
      const categoryTokens = tokenize(product.category ?? "");
      const tagTokens = (product.tags ?? []).flatMap(tokenize);
      const fileTypeTokens = tokenize(product.fileType ?? "");
      const sellerTokens = tokenize(product.sellerName ?? "");
      const score = queryTokens.reduce(
        (total, token) =>
          total +
          scoreFieldTokens(token, titleTokens, 4) +
          scoreFieldTokens(token, tagTokens, 3) +
          scoreFieldTokens(token, categoryTokens, 2) +
          scoreFieldTokens(token, fileTypeTokens, 1) +
          scoreFieldTokens(token, sellerTokens, 1),
        category && (product.category ?? "").toLowerCase() === category.toLowerCase() ? 2 : 0
      );

      return { product, index, score };
    })
    .filter((item) => item.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.product.averageRating ?? 0) - (a.product.averageRating ?? 0) ||
        a.index - b.index
    )
    .slice(0, limit);

  if (scored.length > 0) {
    return {
      recommendations: scored.map(({ product, score }) => ({
        productId: product._id.toString(),
        reason: `Matched ${score > 2 ? "your keywords and product details" : "your search"}.`,
      })),
      usedClosestFallback: false,
    };
  }

  return {
    recommendations: products.slice(0, limit).map((product) => ({
      productId: product._id.toString(),
      reason: "Top-rated catalog asset selected as a close alternative.",
    })),
    usedClosestFallback: products.length > 0,
  };
}

function toProductSummary(product: CatalogProduct) {
  const productId = product._id.toString();
  return {
    _id: productId,
    name: product.name,
    title: product.name,
    slug: product.slug,
    category: product.category,
    price: product.price,
    discountPrice: product.discountPrice ?? null,
    thumbnailUrl: product.thumbnailUrl,
    sellerName: product.sellerName,
    averageRating: product.averageRating ?? 0,
    rating: product.averageRating ?? 0,
    tags: product.tags ?? [],
    fileType: product.fileType ?? "",
  };
}

function getGeneralReply(query: string): string | undefined {
  const normalizedQuery = query.toLowerCase().trim().replace(/[.!?,]+$/g, "");

  if (
    /^(hi|hello|hey|howdy|yo|sup|good morning|good afternoon|good evening)( there)?$/.test(
      normalizedQuery
    ) ||
    /^(how are you|what'?s up)$/.test(normalizedQuery)
  ) {
    return "Hi! Tell me what kind of digital product you're looking for, and I'll help you find it.";
  }

  if (/^(thanks|thank you|cheers)$/.test(normalizedQuery)) {
    return "You're welcome! Tell me what digital product you'd like to explore.";
  }

  const asksMarketplaceInfo =
    /\b(license|licensing|refund|payment|checkout|account|seller|selling|marketplace|pixelmart|download|purchase|order|support)\b/i.test(
      query
    );
  const asksForProducts =
    /\b(find|looking for|recommend|suggest|show me|browse|search for|need|want)\b/i.test(
      query
    );

  if (asksMarketplaceInfo && !asksForProducts) {
    if (/\b(license|licensing)\b/i.test(query)) {
      return "License terms can vary by product. Check the product page before purchasing, and contact the seller if anything is unclear.";
    }
    return "PixelMart is a digital-products marketplace. I can help you discover products here, or you can check the relevant account or product page for details.";
  }

  const asksGeneralQuestion =
    /^(how|what|where|when|why|who|can|do|does|is|are)\b/i.test(query);
  const mentionsProductType =
    /\b(template|templates|asset|assets|icon|icons|logo|logos|font|fonts|theme|themes|plugin|plugins|mockup|mockups|illustration|illustrations|photo|photos|ui|3d|graphics|graphic|presentation|presentations|code|design)\b/i.test(
      query
    );

  if (asksGeneralQuestion && !mentionsProductType && !asksForProducts) {
    return "I can help you discover digital products on PixelMart. Tell me what type of product or category you're interested in.";
  }

  return undefined;
}

async function queryCatalogProducts(category?: string): Promise<CatalogProduct[]> {
  const db = await connectDB();
  const collection = db.collection<CatalogProduct>("products");
  const categoryClause = category?.trim()
    ? {
        category: {
          $regex: `^${category.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
          $options: "i",
        },
      }
    : {};

  const queryProducts = (filter: Record<string, unknown>) =>
    collection
      .find(filter, { projection: CATALOG_PROJECTION })
      .sort({ averageRating: -1, createdAt: -1 })
      .limit(40)
      .toArray();

  // 1. Prefer approved/published items (exact lowercase status)
  let products = await queryProducts({
    status: { $in: ["approved", "published"] },
    ...categoryClause,
  });

  // 2. Retry case-insensitively in case dev/seed DBs use different status casing
  if (products.length === 0) {
    products = await queryProducts({
      status: { $regex: "^(approved|published)$", $options: "i" },
      ...categoryClause,
    });
  }

  // 3. If category filter produced 0 results, broaden across the approved/published catalog
  if (products.length === 0 && category?.trim()) {
    products = await queryProducts({
      status: { $regex: "^(approved|published)$", $options: "i" },
    });
  }

  // 4. Diagnostic check when still empty so seed/status-casing issues never fail silently
  if (products.length === 0) {
    const [totalCount, distinctStatuses] = await Promise.all([
      collection.countDocuments(),
      collection.distinct("status"),
    ]);
    console.warn("[AI recommendations] Catalog query returned 0 approved/published products", {
      totalCount,
      distinctStatuses,
      category: category ?? null,
    });
  }

  return products;
}

export const getRecommendations = catchAsync(async (req: Request, res: Response) => {
  const parsed = recommendationRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || "Invalid recommendation request");
  }

  const { query, category, limit } = parsed.data;
  const generalReply = getGeneralReply(query);
  if (generalReply) {
    console.info("[AI recommendations] provider=fallback kind=general_reply", { query });
    return res.status(200).json({
      reply: generalReply,
      recommendations: [],
      provider: "fallback",
    });
  }

  const products = await queryCatalogProducts(category);
  const productLookup = buildProductLookup(products);
  const apiKey =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.AI_API_KEY?.trim() ||
    "";
  const model = process.env.AI_MODEL?.trim() || GEMINI_DEFAULT_MODEL;

  let recommendations: Recommendation[];
  let summary: string;
  let provider: "gemini" | "fallback";

  if (products.length === 0) {
    recommendations = [];
    summary = "No published catalog products are available right now. Please try again later.";
    provider = "fallback";
    console.info("[AI recommendations] provider=fallback reason=empty_catalog", { query });
  } else if (!apiKey) {
    const fallback = getFallbackRecommendations(query, products, limit, category);
    recommendations = fallback.recommendations;
    summary = fallback.usedClosestFallback
      ? CLOSEST_CATALOG_NOTE
      : "Showing keyword-matched recommendations from the catalog.";
    provider = "fallback";
    console.info("[AI recommendations] provider=fallback reason=missing_api_key", {
      query,
      model,
      count: recommendations.length,
      usedClosestFallback: fallback.usedClosestFallback,
    });
  } else {
    try {
      const result = await getAiRecommendations(
        query,
        products,
        productLookup,
        limit,
        apiKey,
        model
      );

      if (result.recommendations.length > 0) {
        recommendations = result.recommendations;
        summary = result.summary;
        provider = "gemini";
        console.info("[AI recommendations] provider=gemini", {
          query,
          model,
          count: recommendations.length,
        });
      } else {
        const fallback = getFallbackRecommendations(query, products, limit, category);
        recommendations = fallback.recommendations;
        summary = fallback.usedClosestFallback
          ? CLOSEST_CATALOG_NOTE
          : result.summary || "Showing keyword-matched recommendations from the catalog.";
        provider = "fallback";
        console.info("[AI recommendations] provider=fallback reason=zero_ai_matches", {
          query,
          model,
          count: recommendations.length,
          usedClosestFallback: fallback.usedClosestFallback,
        });
      }
    } catch (error) {
      const geminiError = error instanceof GeminiError ? error : null;
      const failureCode = geminiError?.code ?? "unexpected_error";
      const failureMessage = redactSecret(
        error instanceof Error ? error.message : "Unknown Gemini error",
        apiKey
      );
      console.error(
        "[AI recommendations] provider=fallback reason=gemini_failure",
        {
          failureCode,
          status: geminiError?.upstreamStatus ?? null,
          errorMessage: failureMessage,
          model,
          query,
        }
      );

      const fallback = getFallbackRecommendations(query, products, limit, category);
      recommendations = fallback.recommendations;
      summary = fallback.usedClosestFallback
        ? CLOSEST_CATALOG_NOTE
        : "AI recommendations are temporarily unavailable; showing keyword-based recommendations instead.";
      provider = "fallback";
    }
  }

  const seenIds = new Set<string>();
  const hydratedRecommendations = recommendations.flatMap((recommendation) => {
    const product = resolveProduct(productLookup, recommendation.productId);
    if (!product) return [];
    const canonicalId = product._id.toString();
    if (seenIds.has(canonicalId)) return [];
    seenIds.add(canonicalId);
    return [{ ...recommendation, productId: canonicalId, product: toProductSummary(product) }];
  });

  res.status(200).json({
    reply: summary,
    recommendations: hydratedRecommendations,
    summary,
    provider,
  });
});
