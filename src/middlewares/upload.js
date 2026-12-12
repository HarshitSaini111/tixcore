import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import multer from "multer";
import { AppError } from "./error.js";

// Where files are saved on disk. Tests point this somewhere else (see package.json).
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR ?? "uploads");
const POSTER_DIR = path.join(UPLOAD_DIR, "posters");
export const MAX_POSTER_BYTES = 2 * 1024 * 1024; // 2 MB

// multer reads multipart/form-data (the format browsers use for file uploads).
// Kept in memory (at most 2 MB) so the bytes can be checked before anything touches the disk.
const readPoster = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_POSTER_BYTES, files: 1, fields: 0 }, // exactly one file, no extra text fields
}).single("poster");

// Same as readPoster, but multer's own errors (too big, wrong field…) become our error shape.
export function posterUpload(req, res, next) {
  readPoster(req, res, (err) => next(err?.name === "MulterError" ? multerError(err) : err));
}

// The client chooses the filename and the Content-Type, so neither can be trusted:
// a script renamed to poster.png still claims image/png. The first bytes of the file can't lie.
// SVG is deliberately not allowed: it can contain JavaScript.
const SIGNATURES = [
  { ext: "jpg", type: "image/jpeg", matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    ext: "png",
    type: "image/png",
    matches: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    ext: "webp",
    type: "image/webp",
    matches: (b) => b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP",
  },
];

export function detectImage(buffer) {
  return SIGNATURES.find((s) => buffer.length >= 12 && s.matches(buffer)) ?? null;
}

// Saves under a random name: a user can't pick the path (no "../../server.js"),
// can't overwrite someone else's file, and can't guess other uploads. Returns the public URL.
export async function savePoster(buffer, ext) {
  await mkdir(POSTER_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(POSTER_DIR, name), buffer, { flag: "wx" }); // wx = fail rather than overwrite
  return `/uploads/posters/${name}`;
}

// Deletes the file behind a stored poster_url. Missing files are fine (already gone).
export async function deletePoster(url) {
  if (!url) return;
  // basename() keeps only the file name, so a bad value in the DB can't point outside POSTER_DIR.
  try {
    await unlink(path.join(POSTER_DIR, path.basename(url)));
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
}

function multerError(err) {
  if (err.code === "LIMIT_FILE_SIZE") {
    return new AppError(413, `Poster must be at most ${MAX_POSTER_BYTES / 1024 / 1024} MB`, undefined, "PAYLOAD_TOO_LARGE");
  }
  return new AppError(400, `Upload rejected: ${err.message}`, undefined, "INVALID_UPLOAD");
}

