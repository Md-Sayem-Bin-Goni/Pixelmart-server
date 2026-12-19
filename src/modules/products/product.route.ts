import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth";
import { verifySeller } from "../../middlewares/requireRole";
import * as productController from "./product.controller";

const router = Router();

// Public routes
router.get("/", productController.listProducts);
router.get("/featured", productController.featuredProducts);
router.get("/trending", productController.trendingProducts);
router.get("/:idOrSlug", productController.productDetails);

// Seller routes
router.post("/seller", verifyAuth, verifySeller, productController.createProduct);
router.get("/seller/mine", verifyAuth, verifySeller, productController.myProducts);
router.patch("/seller/:id", verifyAuth, verifySeller, productController.updateProduct);
router.delete("/seller/:id", verifyAuth, verifySeller, productController.deleteProduct);

export const productRoutes = router;