import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth.js";
import { verifyBuyerPurchase, verifySeller } from "../../middlewares/requireRole.js";
import * as orderController from "./order.controller.js";

const router = Router();

router.post("/", verifyAuth, verifyBuyerPurchase, orderController.createOrder);
router.get("/mine", verifyAuth, orderController.myOrders);
router.get("/seller/sales", verifyAuth, verifySeller, orderController.sellerSales);
router.get("/:id/download", verifyAuth, orderController.downloadOrderItem);
router.get("/:id/download/:productId", verifyAuth, orderController.downloadOrderItem);
router.get("/:id", verifyAuth, orderController.getOrderById);
router.post("/:id/confirm-payment", verifyAuth, verifyBuyerPurchase, orderController.confirmPayment);

export const orderRoutes = router;