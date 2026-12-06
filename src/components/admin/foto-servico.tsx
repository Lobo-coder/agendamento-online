"use client";

import { useState } from "react";
import Image from "next/image";
import { FotoUpload } from "./foto-upload";

/** Foto do serviço dentro do formulário: guarda a url num campo escondido, que vai junto ao salvar. */
export function FotoServico({ inicial }: { inicial: string | null }) {
  const [url, setUrl] = useState(inicial ?? "");
  return (
    <div className="flex flex-wrap items-center gap-4 sm:col-span-4">
      <input type="hidden" name="foto_url" value={url} />
      {url ? (
        <Image src={url} alt="" width={96} height={96} className="size-24 rounded-2xl object-cover" />
      ) : (
        <span className="grid size-24 place-items-center rounded-2xl bg-surface-2 text-xs text-muted">Sem foto</span>
      )}
      <div className="space-y-2">
        <FotoUpload label={url ? "Trocar foto" : "Escolher foto"} onUrl={setUrl} />
        {url && (
          <button type="button" onClick={() => setUrl("")} className="text-sm text-muted underline hover:text-ink">
            Tirar a foto
          </button>
        )}
        <p className="text-xs text-muted">Opcional. Vale depois de clicar em salvar.</p>
      </div>
    </div>
  );
}
