/**
 * Fotos enviadas pelo painel.
 *
 * - Na Vercel: Vercel Blob (precisa de BLOB_READ_WRITE_TOKEN, que a Vercel cria ao conectar o Blob ao projeto).
 * - Sem o token, só em desenvolvimento: grava em `public/uploads/` (fora do git), para testar sem criar nada.
 *
 * O navegador reduz a foto antes de enviar (ver foto-upload.tsx), então o limite aqui é só uma trava.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, put } from "@vercel/blob";

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

const TYPES: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };

export const isAllowedImageType = (t: string) => t in TYPES;

/** Só apagamos o que foi enviado pelo painel: as fotos que já vêm com o site (/fotos/...) ficam. */
export const isUploadedUrl = (url: string) => url.startsWith("/uploads/") || /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\//.test(url);

export async function saveImage(file: Blob): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const ext = TYPES[file.type];
  if (!ext) return { ok: false, error: "Envie uma foto JPG, PNG ou WebP." };
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) return { ok: false, error: "A foto é grande demais. Tente outra." };
  const name = `${randomUUID()}.${ext}`;

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`fotos/${name}`, file, { access: "public", contentType: file.type, addRandomSuffix: false });
    return { ok: true, url: blob.url };
  }
  if (process.env.NODE_ENV === "production") {
    return { ok: false, error: "O armazenamento de fotos não está configurado (Blob da Vercel)." };
  }
  const dir = path.join(process.cwd(), "public", "uploads");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
  return { ok: true, url: `/uploads/${name}` };
}

/** Apaga a foto do armazenamento (melhor esforço: se falhar, a linha do banco já saiu e isso basta). */
export async function deleteImage(url: string | null | undefined) {
  if (!url || !isUploadedUrl(url) || url.startsWith("/uploads/")) return;
  try {
    await del(url);
  } catch (e) {
    console.error("[storage] não consegui apagar a foto", e);
  }
}
