"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { btn } from "@/components/ui/button";

/** Copia o texto da mensagem para colar onde a profissional quiser (WhatsApp Web, Business, notas). */
export function CopiarMensagem({ texto }: { texto: string }) {
  const [estado, setEstado] = useState<"idle" | "ok" | "erro">("idle");
  return (
    <button
      type="button"
      className={btn("outline", "sm")}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setEstado("ok");
        } catch {
          setEstado("erro");
        }
        setTimeout(() => setEstado("idle"), 2500);
      }}
    >
      {estado === "ok" ? <Check className="size-4" /> : <Copy className="size-4" />}
      {estado === "ok" ? "Copiado" : estado === "erro" ? "Não consegui copiar" : "Copiar mensagem"}
    </button>
  );
}
