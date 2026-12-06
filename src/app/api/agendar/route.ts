import { createBooking } from "@/lib/booking";
import { getSettings } from "@/lib/data";
import { whatsappLink } from "@/lib/format";
import { fillMessage } from "@/lib/messages";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { joinNames } from "@/lib/service-lines";
import { bookingSchema, firstError } from "@/lib/validation";

const ERRORS = {
  servico_invalido: "Um dos serviços escolhidos não está mais disponível.",
  data_invalida: "Essa data não está disponível para agendamento.",
  horario_indisponivel: "Esse horário acabou de ser ocupado. Escolha outro, por favor.",
} as const;

/** POST /api/agendar — cria o agendamento e devolve o link dele e o do WhatsApp de confirmação. */
export async function POST(request: Request) {
  if (!rateLimit(`agendar:${clientIp(request.headers)}`, 8, 10 * 60_000)) {
    return Response.json({ error: "Muitas tentativas. Aguarde alguns minutos." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  // Campo isca: escondido de quem usa o site, só robô preenche. Finge que deu certo e não grava nada.
  if (body && typeof body.website === "string" && body.website.trim() !== "") {
    return Response.json({ id: null, link: null, whatsappUrl: null }, { status: 201 });
  }
  if (!body || typeof body !== "object") return Response.json({ error: "Pedido inválido." }, { status: 400 });
  const parsed = bookingSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: firstError(parsed.error) }, { status: 400 });

  const result = await createBooking(parsed.data);
  if (!result.ok) {
    const status = result.error === "horario_indisponivel" ? 409 : 400;
    return Response.json({ error: ERRORS[result.error], code: result.error }, { status });
  }

  const settings = await getSettings();
  const text = fillMessage(settings.msg_agendamento, {
    nome: parsed.data.nome,
    servico: joinNames(result.lines),
    data: parsed.data.date,
    horario: parsed.data.time,
  });
  return Response.json(
    {
      id: result.id,
      link: `/agendamento/${result.token}`,
      whatsappUrl: settings.whatsapp ? whatsappLink(settings.whatsapp, text) : null,
    },
    { status: 201 },
  );
}
