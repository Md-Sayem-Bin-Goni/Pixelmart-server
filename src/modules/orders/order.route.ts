import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth";
import { verifySeller } from "../../middlewares/requireRole";
import * as orderController from "./order.controller";

const router = Router();

router.post("/", verifyAuth, orderController.createOrder);
router.get("/mine", verifyAuth, orderController.myOrders);
router.get("/seller/sales", verifyAuth, verifySeller, orderController.sellerSales);
router.get("/:id/download", verifyAuth, orderController.downloadOrderItem);
router.get("/:id/download/:productId", verifyAuth, orderController.downloadOrderItem);
router.post("/:id/confirm-payment", verifyAuth, orderController.confirmPayment);

export const orderRoutes = router;