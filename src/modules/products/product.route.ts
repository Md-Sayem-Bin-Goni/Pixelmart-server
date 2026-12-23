import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth.js";
import { verifyAdmin, verifySeller } from "../../middlewares/requireRole.js";
import * as productController from "./product.controller.js";

const router = Router();

// Admin routes
router.get("/admin/all", verifyAuth, verifyAdmin, productController.adminAllProducts);
router.patch("/admin/:id/status", verifyAuth, verifyAdmin, productController.moderateProduct);
router.delete("/admin/:id", verifyAuth, verifyAdmin, productController.adminRemoveProduct);

// Seller routes
router.post("/seller", verifyAuth, verifySeller, productController.createProduct);
router.get("/seller/mine", verifyAuth, verifySeller, productController.myProducts);
router.patch("/seller/:id", verifyAuth, verifySeller, productController.updateProduct);
router.delete("/seller/:id", verifyAuth, verifySeller, productController.deleteProduct);

// Authenticated buyer download guard
router.get("/:id/download", verifyAuth, productController.downloadProduct);

// Public routes
router.get("/", productController.listProducts);
router.get("/featured", productController.featuredProducts);
router.get("/trending", productController.trendingProducts);
router.get("/:idOrSlug", productController.productDetails);

export const productRoutes = router;