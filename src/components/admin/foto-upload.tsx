"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { btn } from "@/components/ui/button";

const MAX_SIDE = 1600;

/** Reduz a foto no próprio navegador (celular tira foto de vários MB) e a converte para WebP. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
  if (!blob) throw new Error("Não consegui preparar a foto.");
  return blob;
}

/** Envia uma foto já reduzida e devolve a url dela. */
async function upload(file: File): Promise<string> {
  const form = new FormData();
  form.set("foto", await shrink(file), "foto.webp");
  const res = await fetch("/api/admin/foto", { method: "POST", body: form });
  const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !body.url) throw new Error(body.error ?? "Não consegui enviar a foto. Tente de novo.");
  return body.url;
}

/**
 * Botão "Escolher foto". Cada foto escolhida é reduzida, enviada e entregue a `onUrl`, que a guarda
 * (galeria: grava na hora; serviço: guarda no formulário). `onUrl` devolve um texto de erro se não deu certo.
 */
export function FotoUpload({
  onUrl,
  multiple = false,
  label = "Escolher foto",
}: {
  onUrl: (url: string) => Promise<string | void> | string | void;
  multiple?: boolean;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onPick(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      for (const file of Array.from(files)) {
        const erro = await onUrl(await upload(file));
        if (erro) throw new Error(erro);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não consegui enviar a foto.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple={multiple} hidden onChange={(e) => onPick(e.target.files)} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className={btn("outline", "md")}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
        {busy ? "Enviando..." : label}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
