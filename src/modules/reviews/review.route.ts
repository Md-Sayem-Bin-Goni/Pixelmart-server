import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth.js";
import { verifyAdmin, verifySeller } from "../../middlewares/requireRole.js";
import * as reviewController from "./review.controller.js";

const router = Router();

// Role-specific static routes MUST come before /:productId
router.get("/mine", verifyAuth, reviewController.getMyReviews);
router.get("/seller/mine", verifyAuth, verifySeller, reviewController.getSellerReviews);
router.get("/admin/all", verifyAuth, verifyAdmin, reviewController.getAdminReviews);

// Review edit/delete by reviewId (owner buyer or admin; admin delete requires reason)
router.patch("/:reviewId", verifyAuth, reviewController.updateReview);
router.delete("/:reviewId", verifyAuth, reviewController.deleteReview);

// Product-scoped routes
router.get("/:productId", reviewController.getReviews);
router.post("/:productId", verifyAuth, reviewController.createOrUpdateReview);

export const reviewRoutes = router;
