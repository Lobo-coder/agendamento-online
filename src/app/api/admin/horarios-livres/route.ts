import type { NextRequest } from "next/server";
import { auth, isAllowedEmail } from "@/auth";
import { getSlotsForManual } from "@/lib/booking";
import { parseServiceIds } from "@/lib/service-lines";

/**
 * GET /api/admin/horarios-livres?date=YYYY-MM-DD&servico=<id>[,<id>…]
 * Horários livres do dia para o "Novo agendamento" do painel. Só a dona do painel (conferido a cada chamada).
 */
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user || !isAllowedEmail(session.user.email)) return Response.json({ error: "Faça login de novo." }, { status: 401 });
  const params = request.nextUrl.searchParams;
  const result = await getSlotsForManual(params.get("date") ?? "", parseServiceIds(params.get("servico")));
  if ("error" in result) return Response.json({ error: result.error }, { status: 400 });
  return Response.json({ slots: result.slots }, { headers: { "Cache-Control": "no-store" } });
}
