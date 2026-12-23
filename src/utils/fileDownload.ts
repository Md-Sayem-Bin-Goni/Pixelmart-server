import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import { Request, Response } from "express";

export interface DownloadAssetInfo {
  orderId?: string;
  productId: string;
  productName?: string;
  fileType?: string;
  fileSize?: number | string;
  storageKey?: string;
  remoteUrl?: string;
}

const MIME_TYPES: Record<string, string> = {
  ".zip": "application/zip",
  ".rar": "application/vnd.rar",
  ".7z": "application/x-7z-compressed",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".fig": "application/octet-stream",
  ".sketch": "application/octet-stream",
  ".psd": "application/octet-stream",
  ".ai": "application/postscript",
  ".eps": "application/postscript",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
};

export function wantsJsonDownload(req: Request): boolean {
  const format = req.query.format;
  const value = Array.isArray(format) ? format[0] : format;
  return typeof value === "string" && value.trim().toLowerCase() === "json";
}

function sanitizeFileName(input: string, fallback = "download"): string {
  const cleaned = input
    .trim()
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^a-zA-Z0-9._ -]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
  return cleaned.slice(0, 120) || fallback;
}

function getExtension(...candidates: Array<string | undefined>): string {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const withoutQuery = candidate.split(/[?#]/)[0];
    const ext = path.extname(withoutQuery).toLowerCase();
    if (ext && /^\.[a-z0-9]{1,10}$/.test(ext)) return ext;
  }
  return "";
}

function buildDownloadFileName(info: DownloadAssetInfo, ext: string): string {
  const base = sanitizeFileName(
    info.productName || `product-${info.productId}`,
    `product-${info.productId}`
  );
  return `${base}${ext}`;
}

function resolveSafeLocalFile(storageKey: string): string | null {
  const key = storageKey.trim();
  if (!key || key.includes("\0") || /^https?:\/\//i.test(key)) return null;
  if (path.isAbsolute(key)) {
    try {
      if (fs.statSync(key).isFile()) return key;
    } catch {
      return null;
    }
    return null;
  }

  const roots = [
    process.cwd(),
    path.resolve(process.cwd(), "storage"),
    path.resolve(process.cwd(), "uploads"),
    path.resolve(process.cwd(), "public"),
  ];

  for (const root of roots) {
    const resolved = path.resolve(root, key);
    const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
    if (resolved !== root && !resolved.startsWith(rootWithSep)) continue;
    try {
      if (fs.statSync(resolved).isFile()) return resolved;
    } catch {
      // File does not exist at this root; check the next candidate.
    }
  }
  return null;
}

function buildLicenseReceipt(info: DownloadAssetInfo): string {
  const downloadedAt = new Date().toISOString();
  const lines = [
    "PixelMart Digital Asset Download Receipt",
    "=========================================",
    "",
    `Product Name : ${info.productName ?? "Unknown product"}`,
    `Product ID   : ${info.productId}`,
    `Order ID     : ${info.orderId ?? "N/A"}`,
    `File Type    : ${info.fileType ?? "N/A"}`,
    `File Size    : ${info.fileSize !== undefined ? String(info.fileSize) : "N/A"}`,
    `Storage Key  : ${info.storageKey ?? "N/A"}`,
    `Downloaded At: ${downloadedAt}`,
    "",
    "This receipt confirms that your purchase was verified and the download",
    "was authorized by PixelMart. Keep this file for your records.",
    "",
  ];
  return lines.join("\n");
}

export async function sendAssetDownload(
  req: Request,
  res: Response,
  info: DownloadAssetInfo
): Promise<void> {
  const storageKey = (info.storageKey || "").trim();
  const remoteUrl =
    info.remoteUrl && /^https?:\/\//i.test(info.remoteUrl)
      ? info.remoteUrl
      : /^https?:\/\//i.test(storageKey)
        ? storageKey
        : undefined;

  // 1. Real local file on disk
  if (storageKey && !/^https?:\/\//i.test(storageKey)) {
    const localFile = resolveSafeLocalFile(storageKey);
    if (localFile) {
      const ext = getExtension(localFile, storageKey) || ".bin";
      const fileName = buildDownloadFileName(info, ext);
      const stat = fs.statSync(localFile);
      const contentType =
        MIME_TYPES[ext] || "application/octet-stream";

      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${fileName}"`
      );
      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Length", String(stat.size));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.status(200);

      await pipeline(fs.createReadStream(localFile), res);
      return;
    }
  }

  // 2. Remote/signed URL configured for the asset
  if (remoteUrl) {
    const ext = getExtension(remoteUrl, storageKey) || ".bin";
    const fileName = buildDownloadFileName(info, ext);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileName}"`
    );
    res.setHeader("Cache-Control", "no-store");
    res.redirect(302, remoteUrl);
    return;
  }

  // 3. Demo/seeded products: generate a clean downloadable license receipt
  const fileName = buildDownloadFileName(info, ".txt");
  const receipt = buildLicenseReceipt(info);
  const buffer = Buffer.from(receipt, "utf-8");

  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${fileName}"`
  );
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Length", String(buffer.length));
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.status(200).send(buffer);
}
