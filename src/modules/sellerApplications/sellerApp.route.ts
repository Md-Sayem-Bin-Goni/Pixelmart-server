import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth";
import * as sellerAppController from "./sellerApp.controller";

const router = Router();

router.post("/", verifyAuth, sellerAppController.applyForSeller);
router.get("/me", verifyAuth, sellerAppController.getMyApplication);

export const sellerAppRoutes = router;