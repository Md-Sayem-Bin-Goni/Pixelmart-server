import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth";
import * as orderController from "./order.controller";

const router = Router();

router.post("/", verifyAuth, orderController.createOrder);

export const orderRoutes = router;