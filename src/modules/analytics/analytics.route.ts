import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth";
import { verifyAdmin } from "../../middlewares/requireRole";
import * as analyticsController from "./analytics.controller";

const router = Router();

router.get("/admin", verifyAuth, verifyAdmin, analyticsController.adminSummary);

export const analyticsRoutes = router;