import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@vercel/blob", () => ({ put: vi.fn(), del: vi.fn() }));

const { MAX_IMAGE_BYTES, isAllowedImageType, isUploadedUrl, saveImage } = await import("./storage");

describe("storage", () => {
  it("só apaga o que foi enviado pelo painel, nunca as fotos que vêm com o site", () => {
    expect(isUploadedUrl("/fotos/exemplo.webp")).toBe(false);
    expect(isUploadedUrl("/uploads/abc.webp")).toBe(true);
    expect(isUploadedUrl("https://abc123.public.blob.vercel-storage.com/fotos/a.webp")).toBe(true);
    expect(isUploadedUrl("https://evil.example.com/a.webp")).toBe(false);
    expect(isUploadedUrl("https://abc.public.blob.vercel-storage.com.evil.com/a.webp")).toBe(false);
  });

  it("aceita só JPG, PNG e WebP", () => {
    expect(isAllowedImageType("image/webp")).toBe(true);
    expect(isAllowedImageType("image/svg+xml")).toBe(false);
    expect(isAllowedImageType("application/pdf")).toBe(false);
  });

  it("recusa tipo errado, arquivo vazio e arquivo grande demais", async () => {
    expect(await saveImage(new Blob(["x"], { type: "image/svg+xml" }))).toMatchObject({ ok: false });
    expect(await saveImage(new Blob([], { type: "image/webp" }))).toMatchObject({ ok: false });
    expect(await saveImage(new Blob([new Uint8Array(MAX_IMAGE_BYTES + 1)], { type: "image/webp" }))).toMatchObject({ ok: false });
  });
});
