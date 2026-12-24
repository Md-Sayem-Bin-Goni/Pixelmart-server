import { Request, Response } from "express";
import { z } from "zod";
import { AppError } from "../../middlewares/errorHandler.js";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/apiResponse.js";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

// Simple in-memory per-IP rate limiter for public registration uploads
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX_REQUESTS = 15;
const uploadRateBuckets = new Map<string, { count: number; resetAt: number }>();

const uploadImageSchema = z
  .object({
    image: z.string().trim().min(1, "Image payload is required").optional(),
    file: z.string().trim().min(1, "Image payload is required").optional(),
    base64: z.string().trim().min(1, "Image payload is required").optional(),
    filename: z.string().trim().max(120).optional(),
    mimeType: z.string().trim().max(64).optional(),
  })
  .refine((data) => Boolean(data.image || data.file || data.base64), {
    message: "Image payload is required",
    path: ["image"],
  });

interface ImgbbResponse {
  success?: boolean;
  data?: {
    url?: string;
    display_url?: string;
  };
  code?: string | number;
  error?: {
    message?: string;
    code?: string | number;
  };
}

interface ParsedUpload {
  buffer: Buffer;
  base64Data: string;
  mimeType: string;
  filename?: string;
}

function redactSecret(value: string, secret: string): string {
  return secret ? value.replaceAll(secret, "[redacted]") : value;
}

function enforceUploadRateLimit(ip: string) {
  const now = Date.now();
  const bucket = uploadRateBuckets.get(ip);

  if (!bucket || now > bucket.resetAt) {
    uploadRateBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return;
  }

  if (bucket.count >= RATE_LIMIT_MAX_REQUESTS) {
    throw new AppError(
      429,
      "Too many image uploads. Please wait a few minutes and try again."
    );
  }

  bucket.count += 1;
}

function detectImageMimeType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // WEBP: "RIFF".... "WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

function validateAndNormalizeBuffer(
  buffer: Buffer,
  declaredMime?: string,
  filename?: string
): ParsedUpload {
  const normalizedDeclared = declaredMime?.toLowerCase().trim() || "";
  if (normalizedDeclared && !ALLOWED_MIME_TYPES.has(normalizedDeclared)) {
    throw new AppError(
      400,
      "Invalid image type. Only JPEG, PNG, and WEBP images are allowed."
    );
  }

  if (buffer.length === 0) {
    throw new AppError(400, "Image file is empty.");
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new AppError(400, "Image exceeds the maximum allowed size of 5MB.");
  }

  const detectedMime = detectImageMimeType(buffer);
  if (!detectedMime || !ALLOWED_MIME_TYPES.has(detectedMime)) {
    throw new AppError(
      400,
      "Unsupported or invalid image format. Only JPEG, PNG, and WEBP are allowed."
    );
  }

  return {
    buffer,
    base64Data: buffer.toString("base64"),
    mimeType: detectedMime,
    filename,
  };
}

function parseBase64Image(rawImage: string, declaredMime?: string, filename?: string): ParsedUpload {
  let mimeType = declaredMime?.toLowerCase().trim() || "";
  let base64Data = rawImage.trim();

  const dataUriMatch = base64Data.match(/^data:([^;]+);base64,(.+)$/s);
  if (dataUriMatch) {
    mimeType = dataUriMatch[1].toLowerCase().trim();
    base64Data = dataUriMatch[2].replace(/\s+/g, "");
  } else {
    base64Data = base64Data.replace(/\s+/g, "");
  }

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64Data)) {
    throw new AppError(400, "Invalid base64 image payload.");
  }

  const buffer = Buffer.from(base64Data, "base64");
  return validateAndNormalizeBuffer(buffer, mimeType, filename);
}

interface MultipartPart {
  name: string;
  filename?: string;
  contentType?: string;
  data: Buffer;
}

function splitBuffer(buf: Buffer, delimiter: Buffer): Buffer[] {
  const parts: Buffer[] = [];
  let start = 0;
  let idx = buf.indexOf(delimiter, start);
  while (idx !== -1) {
    parts.push(buf.subarray(start, idx));
    start = idx + delimiter.length;
    idx = buf.indexOf(delimiter, start);
  }
  parts.push(buf.subarray(start));
  return parts;
}

function parseMultipartFormData(rawBody: Buffer, contentType: string): MultipartPart[] {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  const boundary = boundaryMatch?.[1] || boundaryMatch?.[2];
  if (!boundary) {
    throw new AppError(400, "Missing multipart/form-data boundary.");
  }

  const delimiter = Buffer.from(`--${boundary}`);
  const headerSeparator = Buffer.from("\r\n\r\n");
  const segments = splitBuffer(rawBody, delimiter);
  const parts: MultipartPart[] = [];

  for (const segment of segments) {
    // Skip preamble and closing "--"
    if (segment.length === 0) continue;
    const trimmedStart =
      segment[0] === 0x0d && segment[1] === 0x0a ? segment.subarray(2) : segment;
    if (trimmedStart.subarray(0, 2).toString("ascii") === "--") continue;

    const sepIdx = trimmedStart.indexOf(headerSeparator);
    if (sepIdx === -1) continue;

    const rawHeaders = trimmedStart.subarray(0, sepIdx).toString("utf8");
    let data = trimmedStart.subarray(sepIdx + headerSeparator.length);
    if (data.length >= 2 && data[data.length - 2] === 0x0d && data[data.length - 1] === 0x0a) {
      data = data.subarray(0, data.length - 2);
    }

    const dispositionMatch = rawHeaders.match(/content-disposition:\s*form-data;([^\r\n]+)/i);
    if (!dispositionMatch) continue;

    const nameMatch = dispositionMatch[1].match(/name="([^"]+)"/i);
    if (!nameMatch) continue;

    const filenameMatch = dispositionMatch[1].match(/filename="([^"]*)"/i);
    const partCtMatch = rawHeaders.match(/content-type:\s*([^\r\n;]+)/i);

    parts.push({
      name: nameMatch[1],
      filename: filenameMatch?.[1] || undefined,
      contentType: partCtMatch?.[1]?.trim(),
      data,
    });
  }

  return parts;
}

function extractUploadFromRequest(req: Request): ParsedUpload {
  const contentType = (req.headers["content-type"] ?? "").toLowerCase();

  if (contentType.includes("multipart/form-data")) {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new AppError(
        400,
        'Missing image file. Send multipart/form-data with field name "image" (or "file").'
      );
    }

    const parts = parseMultipartFormData(req.body, req.headers["content-type"] ?? "");
    const filePart =
      parts.find((part) => part.name === "image") ??
      parts.find((part) => part.name === "file");

    if (!filePart) {
      throw new AppError(
        400,
        'Missing image file. Send multipart/form-data with field name "image" (or "file").'
      );
    }

    return validateAndNormalizeBuffer(
      filePart.data,
      filePart.contentType,
      filePart.filename
    );
  }

  const parsed = uploadImageSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(
      400,
      parsed.error.issues[0]?.message ||
        'Invalid image upload payload. Send multipart/form-data ("image" or "file") or JSON { image }.'
    );
  }

  return parseBase64Image(
    parsed.data.image ?? parsed.data.file ?? parsed.data.base64!,
    parsed.data.mimeType,
    parsed.data.filename
  );
}

export const uploadImage = catchAsync(async (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  enforceUploadRateLimit(clientIp);

  const apiKey = process.env.IMGBB_API_KEY?.trim();
  if (!apiKey) {
    console.error(
      "[imgbb upload] configuration error: IMGBB_API_KEY is not configured"
    );
    return res.status(503).json({
      success: false,
      message: "Image upload service is unavailable (IMGBB_API_KEY is not configured).",
    });
  }

  let upload: ParsedUpload;
  try {
    upload = extractUploadFromRequest(req);
  } catch (error) {
    console.error(
      "[imgbb upload] invalid upload request:",
      error instanceof Error ? error.message : "Unknown validation error"
    );
    throw error;
  }

  const formData = new FormData();
  formData.append("key", apiKey);

  const ext =
    upload.mimeType === "image/png"
      ? "png"
      : upload.mimeType === "image/webp"
        ? "webp"
        : "jpg";
  const safeName = upload.filename
    ? upload.filename.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 80) || `upload.${ext}`
    : `upload.${ext}`;

  const imageBlob = new Blob([new Uint8Array(upload.buffer)], {
    type: upload.mimeType,
  });
  formData.append("image", imageBlob, safeName);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  let response: globalThis.Response;
  try {
    response = await fetch("https://api.imgbb.com/1/upload", {
      method: "POST",
      body: formData,
      signal: controller.signal,
    });
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "AbortError";
    const message = isTimeout
      ? "Image upload timed out while contacting imgbb."
      : `Failed to connect to imgbb: ${
          error instanceof Error ? error.message : "Network error"
        }`;
    console.error("[imgbb upload] network/timeout error:", {
      isTimeout,
      message,
    });
    return res.status(502).json({
      success: false,
      message,
      upstreamStatus: null,
    });
  } finally {
    clearTimeout(timeoutId);
  }

  const payload = (await response.json().catch(() => null)) as ImgbbResponse | null;
  if (!response.ok || payload?.success !== true || !payload.data?.url) {
    const isUpstreamClientError =
      response.status >= 400 && response.status < 500;
    const errorCode = payload?.error?.code ?? payload?.code ?? null;
    const rawErrorMessage =
      payload?.error?.message ||
      (isUpstreamClientError
        ? `Image upload was rejected by imgbb (HTTP ${response.status}${
            errorCode !== null ? `, code ${errorCode}` : ""
          })`
        : "Image upload failed at imgbb");
    const errorMessage = redactSecret(rawErrorMessage, apiKey);
    const responseStatus = isUpstreamClientError ? response.status : 502;

    console.error("[imgbb upload] upstream error:", {
      upstreamStatus: response.status,
      code: errorCode,
      message: errorMessage,
    });
    return res.status(responseStatus).json({
      success: false,
      message: errorMessage,
      upstreamStatus: response.status,
      code: errorCode,
    });
  }

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Image uploaded successfully",
    data: {
      url: payload.data.url,
      displayUrl: payload.data.display_url || payload.data.url,
    },
  });
});
