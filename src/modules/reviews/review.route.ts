import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth.js";
import * as reviewController from "./review.controller.js";

const router = Router();

router.get("/:productId", reviewController.getReviews);
router.post("/:productId", verifyAuth, reviewController.createOrUpdateReview);

export const reviewRoutes = router;