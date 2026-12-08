import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import type { Request } from "express";
import type { AttachmentCategory } from "@rizchat/shared";
import { config } from "./config.js";

export const UPLOAD_ROOT = path.resolve(process.cwd(), config.UPLOAD_DIR);
export const MAX_FILE_BYTES = config.MAX_UPLOAD_MB * 1024 * 1024;
export const MAX_FILES_PER_UPLOAD = 5;

const ALLOWED_EXT_MAP: Record<
  string,
  { mime: string; category: AttachmentCategory; magic: "png" | "jpeg" | "webp" | "gif" | "mp4" | "webm" | "mp3" | "wav" | "ogg" | "pdf" | "zip" | "ole2" | "txt" }
> = {
  ".png": { mime: "image/png", category: "image", magic: "png" },
  ".jpg": { mime: "image/jpeg", category: "image", magic: "jpeg" },
  ".jpeg": { mime: "image/jpeg", category: "image", magic: "jpeg" },
  ".webp": { mime: "image/webp", category: "image", magic: "webp" },
  ".gif": { mime: "image/gif", category: "image", magic: "gif" },
  ".mp4": { mime: "video/mp4", category: "video", magic: "mp4" },
  ".webm": { mime: "video/webm", category: "video", magic: "webm" },
  ".mp3": { mime: "audio/mpeg", category: "audio", magic: "mp3" },
  ".wav": { mime: "audio/wav", category: "audio", magic: "wav" },
  ".ogg": { mime: "audio/ogg", category: "audio", magic: "ogg" },
  ".m4a": { mime: "audio/mp4", category: "audio", magic: "mp4" },
  ".pdf": { mime: "application/pdf", category: "document", magic: "pdf" },
  ".docx": {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    category: "document",
    magic: "zip",
  },
  ".xlsx": {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    category: "document",
    magic: "zip",
  },
  ".pptx": {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    category: "document",
    magic: "zip",
  },
  ".doc": { mime: "application/msword", category: "document", magic: "ole2" },
  ".xls": { mime: "application/vnd.ms-excel", category: "document", magic: "ole2" },
  ".ppt": { mime: "application/vnd.ms-powerpoint", category: "document", magic: "ole2" },
  ".zip": { mime: "application/zip", category: "document", magic: "zip" },
  ".txt": { mime: "text/plain; charset=utf-8", category: "document", magic: "txt" },
};

function matchesMagic(buf: Buffer, magic: string): boolean {
  if (magic === "txt") {
    if (buf.includes(0x00)) return false;
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(buf);
      return true;
    } catch {
      return false;
    }
  }
  if (buf.length < 4) return false;
  switch (magic) {
    case "png":
      return (
        buf.length >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
      );
    case "jpeg":
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case "webp":
      return (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString("ascii") === "RIFF" &&
        buf.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case "gif": {
      const hdr = buf.subarray(0, 6).toString("ascii");
      return hdr === "GIF87a" || hdr === "GIF89a";
    }
    case "mp4":
      return buf.length >= 8 && buf.subarray(4, 8).toString("ascii") === "ftyp";
    case "webm":
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    case "mp3":
      return (
        buf.subarray(0, 3).toString("ascii") === "ID3" ||
        (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
      );
    case "wav":
      return (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString("ascii") === "RIFF" &&
        buf.subarray(8, 12).toString("ascii") === "WAVE"
      );
    case "ogg":
      return buf.subarray(0, 4).toString("ascii") === "OggS";
    case "pdf":
      return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
    case "zip":
      return (
        buf[0] === 0x50 &&
        buf[1] === 0x4b &&
        ((buf[2] === 0x03 && buf[3] === 0x04) || (buf[2] === 0x05 && buf[3] === 0x06))
      );
    case "ole2":
      return (
        buf.length >= 8 &&
        buf[0] === 0xd0 &&
        buf[1] === 0xcf &&
        buf[2] === 0x11 &&
        buf[3] === 0xe0 &&
        buf[4] === 0xa1 &&
        buf[5] === 0xb1 &&
        buf[6] === 0x1a &&
        buf[7] === 0xe1
      );
    default:
      return false;
  }
}

export function sanitizeOriginalFilename(rawName: string): string {
  const base = path.basename(rawName || "attachment").replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "_").trim();
  return (base || "attachment").slice(0, 200);
}

export function validateFileBuffer(rawName: string, buffer: Buffer): {
  originalName: string;
  mimeType: string;
  category: AttachmentCategory;
  ext: string;
} {
  if (!buffer.length) {
    throw Object.assign(new Error("Empty files cannot be uploaded"), { status: 400 });
  }
  if (buffer.length > MAX_FILE_BYTES) {
    throw Object.assign(new Error(`File exceeds maximum size of ${config.MAX_UPLOAD_MB} MB`), { status: 413 });
  }
  const originalName = sanitizeOriginalFilename(rawName);
  const ext = path.extname(originalName).toLowerCase();
  const spec = ALLOWED_EXT_MAP[ext];
  if (!spec) {
    throw Object.assign(new Error(`File type "${ext || "unknown"}" is not permitted`), { status: 400 });
  }
  if (!matchesMagic(buffer, spec.magic)) {
    throw Object.assign(
      new Error(`File contents do not match the declared "${ext}" format`),
      { status: 400 }
    );
  }
  return { originalName, mimeType: spec.mime, category: spec.category, ext };
}

export function resolveSafeUploadPath(storageName: string): string {
  const safeBase = path.basename(storageName);
  if (safeBase !== storageName || !/^[a-f0-9-]+\.[a-z0-9]+$/i.test(safeBase)) {
    throw Object.assign(new Error("Invalid storage identifier"), { status: 400 });
  }
  const resolved = path.resolve(UPLOAD_ROOT, safeBase);
  if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) {
    throw Object.assign(new Error("Invalid storage path"), { status: 400 });
  }
  return resolved;
}

export async function saveValidatedFile(
  rawName: string,
  buffer: Buffer
): Promise<{
  storageName: string;
  originalName: string;
  mimeType: string;
  size: number;
  category: AttachmentCategory;
}> {
  const validated = validateFileBuffer(rawName, buffer);
  await fsp.mkdir(UPLOAD_ROOT, { recursive: true });
  const storageName = `${crypto.randomUUID()}${validated.ext}`;
  const fullPath = resolveSafeUploadPath(storageName);
  await fsp.writeFile(fullPath, buffer);
  return {
    storageName,
    originalName: validated.originalName,
    mimeType: validated.mimeType,
    size: buffer.length,
    category: validated.category,
  };
}

export async function copyStoredFile(storageName: string, originalName: string) {
  const fullPath = resolveSafeUploadPath(storageName);
  const buffer = await fsp.readFile(fullPath);
  return saveValidatedFile(originalName, buffer);
}

export async function deleteStoredFile(storageName: string): Promise<void> {
  try {
    const fullPath = resolveSafeUploadPath(storageName);
    await fsp.unlink(fullPath);
  } catch {
    // Ignore missing file on cleanup
  }
}

export function openUploadStream(storageName: string): fs.ReadStream {
  const fullPath = resolveSafeUploadPath(storageName);
  return fs.createReadStream(fullPath);
}

export async function parseMultipartFiles(req: Request): Promise<Array<{ name: string; buffer: Buffer }>> {
  const contentType = req.headers["content-type"] ?? "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    throw Object.assign(new Error("Expected multipart/form-data request"), { status: 400 });
  }

  const maxTotalBytes = MAX_FILE_BYTES * MAX_FILES_PER_UPLOAD + 512 * 1024;
  let totalBytes = 0;

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxTotalBytes) {
      throw Object.assign(new Error(`Total upload exceeds ${MAX_FILES_PER_UPLOAD} × ${config.MAX_UPLOAD_MB} MB limit`), {
        status: 413,
      });
    }
    chunks.push(buf);
  }

  const bodyStream = Readable.toWeb(Readable.from(Buffer.concat(chunks))) as globalThis.ReadableStream;
  const response = new Response(bodyStream, { headers: { "content-type": contentType } });
  let formData: FormData;
  try {
    formData = await response.formData();
  } catch {
    throw Object.assign(new Error("Malformed multipart form payload"), { status: 400 });
  }

  const entries = [...formData.getAll("files"), ...formData.getAll("file")];
  const files = entries.filter((entry): entry is File => typeof entry !== "string");
  if (!files.length) {
    throw Object.assign(new Error("No files supplied"), { status: 400 });
  }
  if (files.length > MAX_FILES_PER_UPLOAD) {
    throw Object.assign(new Error(`At most ${MAX_FILES_PER_UPLOAD} files may be uploaded at once`), { status: 400 });
  }

  const result: Array<{ name: string; buffer: Buffer }> = [];
  for (const file of files) {
    const ab = await file.arrayBuffer();
    result.push({ name: file.name, buffer: Buffer.from(ab) });
  }
  return result;
}
