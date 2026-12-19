import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth";
import { verifyAdmin } from "../../middlewares/requireRole";
import * as userController from "./user.controller";

const router = Router();

// Logged-in user routes
router.get("/me", verifyAuth, userController.getMe);
router.patch("/me", verifyAuth, userController.updateMe);

// Admin only routes
router.get("/admin/all", verifyAuth, verifyAdmin, userController.getAllUsers);
router.patch("/admin/:id/role", verifyAuth, verifyAdmin, userController.updateUserRole);
router.patch("/admin/:id/block", verifyAuth, verifyAdmin, userController.toggleUserBlock);

export const userRoutes = router;