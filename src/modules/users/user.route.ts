import { Router } from "express";
import { verifyAuth } from "../../middlewares/verifyAuth";
import * as userController from "./user.controller";

const router = Router();

router.get("/me", verifyAuth, userController.getMe);
router.patch("/me", verifyAuth, userController.updateMe);

export const userRoutes = router;