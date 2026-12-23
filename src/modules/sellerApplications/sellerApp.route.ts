import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth.js";
import { verifyAdmin } from "../../middlewares/requireRole.js";
import * as sellerAppController from "./sellerApp.controller.js";

const router = Router();

// Logged-in Buyer routes
router.post("/", verifyAuth, sellerAppController.applyForSeller);
router.get("/me", verifyAuth, sellerAppController.getMyApplication);

// Admin only routes
router.get("/admin/all", verifyAuth, verifyAdmin, sellerAppController.getAllApplications);
router.patch("/admin/:id/review", verifyAuth, verifyAdmin, sellerAppController.reviewApplication);

export const sellerAppRoutes = router;