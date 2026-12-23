import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth.js";
import { verifyBuyerPurchase } from "../../middlewares/requireRole.js";
import * as paymentController from "./payment.controller.js";

const router = Router();

router.post("/init", verifyAuth, verifyBuyerPurchase, paymentController.initPayment);
router.post("/sslcommerz/init", verifyAuth, verifyBuyerPurchase, paymentController.initPayment);

router.post("/sslcommerz/success", paymentController.sslcommerzSuccess);
router.get("/sslcommerz/success", paymentController.sslcommerzSuccess);

router.post("/sslcommerz/fail", paymentController.sslcommerzFail);
router.get("/sslcommerz/fail", paymentController.sslcommerzFail);

router.post("/sslcommerz/cancel", paymentController.sslcommerzCancel);
router.get("/sslcommerz/cancel", paymentController.sslcommerzCancel);

router.post("/sslcommerz/ipn", paymentController.sslcommerzIpn);

export const paymentRoutes = router;
