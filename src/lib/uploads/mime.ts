/**
 * Browsers on Windows often leave `File.type` empty for `.webp` (and
 * sometimes `.heic`). Uploads then arrived as `application/octet-stream`
 * and the allowlist rejected them. Prefer a specific reported type, and
 * fall back to the extension only when the browser did not name one.
 */

const MIME_BY_EXTENSION: Record<string, string> = {
  webp: "image/webp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  svg: "image/svg+xml",
  pdf: "application/pdf",
};

export function mimeFromFileName(fileName: string): string | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[ext] ?? null;
}

export function resolveUploadMime(fileName: string, reported: string): string {
  const type = reported.trim().toLowerCase();
  if (type === "image/jpg" || type === "image/pjpeg") return "image/jpeg";
  if (type === "image/x-png") return "image/png";
  if (type === "image/svg") return "image/svg+xml";
  if (type && type !== "application/octet-stream") return type;
  return mimeFromFileName(fileName) ?? (type || "application/octet-stream");
}

export function isImageUpload(file: { name: string; type: string }): boolean {
  return resolveUploadMime(file.name, file.type).startsWith("image/");
}

/** `image/*` alone hides WebP in the Windows file dialog when the OS has no MIME for it. */
export const IMAGE_FILE_ACCEPT = "image/*,.webp,.jpg,.jpeg,.png,.heic,.heif";
