import express, { NextFunction, Request, Response, Router } from "express";
import { uploadImage } from "./upload.controller.js";

const router = Router();

const rawMultipartParser = express.raw({
  type: (req) => {
    const ct = req.headers["content-type"] ?? "";
    return ct.toLowerCase().includes("multipart/form-data");
  },
  limit: "6mb",
});

const jsonUploadParser = express.json({ limit: "8mb" });

function uploadBodyParser(req: Request, res: Response, next: NextFunction) {
  const ct = (req.headers["content-type"] ?? "").toLowerCase();
  if (ct.includes("multipart/form-data")) {
    return rawMultipartParser(req, res, next);
  }
  return jsonUploadParser(req, res, next);
}

// Supports both multipart/form-data (field "image" or "file") and base64 JSON
router.post("/image", uploadBodyParser, uploadImage);

export const uploadRoutes = router;
