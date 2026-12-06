import type { NextRequest } from "next/server";
import { getAvailableSlots } from "@/lib/booking";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { parseServiceIds } from "@/lib/service-lines";

/** GET /api/horarios?data=YYYY-MM-DD&servico=<id>[,<id>…] — horários livres do dia para os serviços. */
export async function GET(request: NextRequest) {
  if (!rateLimit(`horarios:${clientIp(request.headers)}`, 120, 60_000)) {
    return Response.json({ error: "Muitas requisições. Aguarde um instante." }, { status: 429 });
  }
  const params = request.nextUrl.searchParams;
  const result = await getAvailableSlots(params.get("data") ?? "", parseServiceIds(params.get("servico")));
  if ("error" in result) return Response.json({ error: result.error }, { status: 400 });
  return Response.json({ horarios: result.slots }, { headers: { "Cache-Control": "no-store" } });
}
