"use client";

import { addPhoto } from "@/app/admin/(painel)/actions";
import { FotoUpload } from "./foto-upload";

/** Envia fotos para a galeria do site: cada uma entra no fim assim que sobe. */
export function GaleriaUpload() {
  return <FotoUpload multiple label="Adicionar fotos" onUrl={addPhoto} />;
}
