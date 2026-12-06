import type { NextRequest } from "next/server";
import { getAvailableDates } from "@/lib/booking";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { parseServiceIds } from "@/lib/service-lines";

/** GET /api/disponibilidade?mes=YYYY-MM&servico=<id>[,<id>…] — dias do mês com algum horário livre. */
export async function GET(request: NextRequest) {
  if (!rateLimit(`disponibilidade:${clientIp(request.headers)}`, 120, 60_000)) {
    return Response.json({ error: "Muitas requisições. Aguarde um instante." }, { status: 429 });
  }
  const params = request.nextUrl.searchParams;
  const mes = params.get("mes") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return Response.json({ error: "mes_invalido" }, { status: 400 });
  const result = await getAvailableDates(mes, parseServiceIds(params.get("servico")));
  if ("error" in result) return Response.json({ error: result.error }, { status: 400 });
  return Response.json({ datas: result.dates }, { headers: { "Cache-Control": "no-store" } });
}
