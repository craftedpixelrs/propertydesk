import { describe, expect, it } from "vitest";

import { isImageUpload, resolveUploadMime } from "@/lib/uploads/mime";

describe("resolveUploadMime", () => {
  it("keeps a specific type the browser already reported", () => {
    expect(resolveUploadMime("photo.webp", "image/webp")).toBe("image/webp");
    expect(resolveUploadMime("scan.pdf", "application/pdf")).toBe("application/pdf");
  });

  it("treats a WebP with an empty or generic type as an image", () => {
    expect(resolveUploadMime("Stan-12.webp", "")).toBe("image/webp");
    expect(resolveUploadMime("Stan-12.WEBP", "application/octet-stream")).toBe("image/webp");
    expect(isImageUpload({ name: "Stan-12.webp", type: "" })).toBe(true);
  });

  it("normalises legacy jpeg, png and svg aliases", () => {
    expect(resolveUploadMime("a.jpg", "image/jpg")).toBe("image/jpeg");
    expect(resolveUploadMime("a.png", "image/x-png")).toBe("image/png");
    expect(resolveUploadMime("logo.svg", "image/svg")).toBe("image/svg+xml");
  });
});
