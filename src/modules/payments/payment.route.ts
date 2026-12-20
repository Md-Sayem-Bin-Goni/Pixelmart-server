import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth";
import * as paymentController from "./payment.controller";

const router = Router();

router.post("/init", verifyAuth, paymentController.initPayment);

export const paymentRoutes = router;