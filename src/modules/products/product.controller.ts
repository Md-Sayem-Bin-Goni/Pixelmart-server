import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { AppError } from "../../middlewares/errorHandler.js";
import { createProductSchema, rejectProductSchema, updateProductSchema } from "./product.validation.js";
import * as productService from "./product.service.js";
import { sendAssetDownload, wantsJsonDownload } from "../../utils/fileDownload.js";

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


export const createProduct = catchAsync(async (req: Request, res: Response) => {
  const parsed = createProductSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || "Invalid product data");
  }

  const data = await productService.createSellerProduct(
    { id: req.user!.id, name: req.user!.name },
    parsed.data
  );

  sendResponse({
    res,
    statusCode: 201,
    success: true,
    message: "Product submitted for Admin approval",
    data,
  });
});

export const myProducts = catchAsync(async (req: Request, res: Response) => {
  const result = await productService.getMySellerProductsPaginated(
    req.user!.id,
    req.query.page !== undefined ? Number(req.query.page) : undefined,
    req.query.limit !== undefined ? Number(req.query.limit) : undefined
  );
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Seller products fetched",
    data: result.items,
    meta: result.meta,
  });
});

export const updateProduct = catchAsync(async (req: Request, res: Response) => {
  const parsed = updateProductSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || "Invalid update data");
  }

  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const data = await productService.updateSellerProduct(id, req.user!.id, parsed.data);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Product updated successfully",
    data,
  });
});

export const deleteProduct = catchAsync(async (req: Request, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const data = await productService.deleteSellerProduct(id, req.user!.id);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Product deleted successfully",
    data,
  });
});


export const adminAllProducts = catchAsync(async (req: Request, res: Response) => {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const data = await productService.getAllProductsForAdmin(status);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "All products fetched for admin",
    data,
  });
});

export const moderateProduct = catchAsync(async (req: Request, res: Response) => {
  const status = req.body?.status as "approved" | "rejected" | "archived";
  if (!["approved", "rejected", "archived"].includes(status)) {
    throw new AppError(400, "Status must be approved, rejected, or archived");
  }

  let rejectionReason: string | undefined;
  if (status === "rejected") {
    const parsed = rejectProductSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.issues[0]?.message || "Rejection reason required");
    }
    rejectionReason = parsed.data.rejectionReason;
  }

  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const data = await productService.moderateProductStatus(id, status, rejectionReason);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: `Product marked as ${status}`,
    data,
  });
});

export const adminRemoveProduct = catchAsync(async (req: Request, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const data = await productService.adminDeleteProduct(id);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Product deleted by Admin",
    data,
  });
});

export const downloadProduct = catchAsync(async (req: Request, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const data = await productService.getVerifiedDownloadKey(id, req.user!.id);

  if (wantsJsonDownload(req)) {
    sendResponse({
      res,
      statusCode: 200,
      success: true,
      message: "Download authorized",
      data,
    });
    return;
  }

  await sendAssetDownload(req, res, {
    orderId: data.orderId,
    productId: data.productId,
    productName: data.productName,
    fileType: data.fileType,
    fileSize: data.fileSize,
    storageKey: data.storageKey,
  });
});