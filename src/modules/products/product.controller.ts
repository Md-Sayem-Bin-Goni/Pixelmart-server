import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/apiResponse";
import * as productService from "./product.service";

export const listProducts = catchAsync(async (req: Request, res: Response) => {
  const sortRaw = typeof req.query.sort === "string" ? req.query.sort : undefined;
  const allowedSorts = ["price_asc", "price_desc", "newest", "popular"] as const;
  const sort = allowedSorts.includes(sortRaw as (typeof allowedSorts)[number])
    ? (sortRaw as (typeof allowedSorts)[number])
    : "newest";

  const result = await productService.queryPublicProducts({
    search: typeof req.query.search === "string" ? req.query.search : undefined,
    category: typeof req.query.category === "string" ? req.query.category : undefined,
    fileType: typeof req.query.fileType === "string" ? req.query.fileType : undefined,
    minPrice: req.query.minPrice !== undefined ? Number(req.query.minPrice) : undefined,
    maxPrice: req.query.maxPrice !== undefined ? Number(req.query.maxPrice) : undefined,
    minRating: req.query.minRating !== undefined ? Number(req.query.minRating) : undefined,
    sort,
    page: req.query.page !== undefined ? Number(req.query.page) : 1,
    limit: req.query.limit !== undefined ? Number(req.query.limit) : 12,
  });

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Products fetched successfully",
    data: result.items,
    meta: result.meta,
  });
});

export const featuredProducts = catchAsync(async (_req: Request, res: Response) => {
  const data = await productService.getFeaturedProducts(6);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Featured products fetched",
    data,
  });
});

export const trendingProducts = catchAsync(async (_req: Request, res: Response) => {
  const data = await productService.getTrendingProducts(8);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Trending products fetched",
    data,
  });
});

export const productDetails = catchAsync(async (req: Request, res: Response) => {
  const idOrSlug = Array.isArray(req.params.idOrSlug)
    ? req.params.idOrSlug[0]
    : req.params.idOrSlug;
  const data = await productService.getPublicProductByIdOrSlug(idOrSlug);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Product details fetched",
    data,
  });
});