import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth.js";
import { verifyAdmin } from "../../middlewares/requireRole.js";
import * as analyticsController from "./analytics.controller.js";

const router = Router();

router.get("/admin", verifyAuth, verifyAdmin, analyticsController.adminSummary);

export const analyticsRoutes = router;