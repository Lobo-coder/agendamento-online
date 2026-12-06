import { auth, isAllowedEmail } from "@/auth";
import { rateLimit } from "@/lib/rate-limit";
import { MAX_IMAGE_BYTES, saveImage } from "@/lib/storage";

/**
 * POST /api/admin/foto — recebe UMA foto (já reduzida pelo navegador) e devolve a url.
 * Só a dona do painel envia: a checagem é feita aqui, no servidor, a cada chamada.
 */
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user || !isAllowedEmail(session.user.email)) return Response.json({ error: "Faça login de novo." }, { status: 401 });
  if (!rateLimit(`foto:${session.user.email}`, 60, 10 * 60_000)) return Response.json({ error: "Muitos envios. Aguarde alguns minutos." }, { status: 429 });

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_IMAGE_BYTES + 64 * 1024) return Response.json({ error: "A foto é grande demais. Tente outra." }, { status: 413 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("foto");
  if (!(file instanceof Blob)) return Response.json({ error: "Nenhuma foto enviada." }, { status: 400 });

  const saved = await saveImage(file);
  if (!saved.ok) return Response.json({ error: saved.error }, { status: 400 });
  return Response.json({ url: saved.url }, { status: 201 });
}
