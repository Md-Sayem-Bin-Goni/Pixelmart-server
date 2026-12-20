import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/apiResponse";
import { AppError } from "../../middlewares/errorHandler";
import { createOrderSchema } from "./order.validation";
import * as orderService from "./order.service";

export const createOrder = catchAsync(async (req: Request, res: Response) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || "Invalid order payload");
  }

  const data = await orderService.createOrder(
    {
      id: req.user!.id,
      name: req.user!.name,
      email: req.user!.email,
    },
    parsed.data
  );

  sendResponse({
    res,
    statusCode: 201,
    success: true,
    message: "Order created with server-verified pricing",
    data,
  });
});