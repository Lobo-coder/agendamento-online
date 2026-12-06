import Image from "next/image";
import { ArrowDown, ArrowUp } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { GaleriaUpload } from "@/components/admin/galeria-upload";
import { Card, PageTitle } from "@/components/admin/page-title";
import { listGallery } from "@/lib/data";
import { movePhoto, removePhoto } from "../actions";

export default async function GaleriaPage() {
  const fotos = await listGallery();
  return (
    <>
      <PageTitle title="Galeria" subtitle="As fotos do carrossel “Trabalhos” na página inicial, na ordem em que aparecem." />
      <Card className="mb-6">
        <p className="mb-3 text-sm text-muted">Escolha uma ou várias fotos do celular. Elas são reduzidas sozinhas e entram no fim da lista.</p>
        <GaleriaUpload />
      </Card>
      {fotos.length === 0 ? (
        <p className="text-sm text-muted">Nenhuma foto ainda. O carrossel só aparece no site quando houver fotos.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {fotos.map((f, i) => (
            <li key={f.id} className="overflow-hidden rounded-2xl border border-line bg-surface">
              <Image src={f.url} alt={f.alt} width={320} height={400} sizes="(min-width: 1024px) 240px, 45vw" className="aspect-[4/5] w-full object-cover" />
              <div className="flex items-center justify-between gap-2 p-2">
                <div className="flex gap-1">
                  <MoveButton id={f.id} dir="up" disabled={i === 0} />
                  <MoveButton id={f.id} dir="down" disabled={i === fotos.length - 1} />
                </div>
                <ActionForm action={removePhoto} confirm="Apagar esta foto da galeria?">
                  <input type="hidden" name="id" value={f.id} />
                  <SubmitButton variant="danger" size="sm">
                    Apagar
                  </SubmitButton>
                </ActionForm>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function MoveButton({ id, dir, disabled }: { id: string; dir: "up" | "down"; disabled: boolean }) {
  const Icon = dir === "up" ? ArrowUp : ArrowDown;
  return (
    <ActionForm action={movePhoto}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="dir" value={dir} />
      <button type="submit" disabled={disabled} aria-label={dir === "up" ? "Mover para antes" : "Mover para depois"} className="grid size-9 place-items-center rounded-full border border-line hover:bg-surface-2 disabled:opacity-30">
        <Icon className="size-4" />
      </button>
    </ActionForm>
  );
}
