import { Router } from "express";
import * as productController from "./product.controller";

const router = Router();

router.get("/", productController.listProducts);
router.get("/featured", productController.featuredProducts);
router.get("/trending", productController.trendingProducts);
router.get("/:idOrSlug", productController.productDetails);

export const productRoutes = router;