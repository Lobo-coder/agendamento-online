import type { Metadata } from "next";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, MessageCircle } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { CopiarMensagem } from "@/components/admin/copiar-mensagem";
import { MensagensAbas } from "@/components/admin/mensagens-abas";
import { Card, PageTitle } from "@/components/admin/page-title";
import { btn } from "@/components/ui/button";
import { getSettings, listAppointments } from "@/lib/data";
import { formatPhone, whatsappLink } from "@/lib/format";
import { weeklyMessage } from "@/lib/messages";
import { defaultReminderWeek, groupWeeklyReminders } from "@/lib/reminders";
import { addDays, capitalize, formatDateLong, formatDateShort, isValidDate, nowInTz, timePart, todayInTz, weekdayOf } from "@/lib/time";
import { markReminders } from "../actions";

export const metadata: Metadata = { title: "Lembretes da semana" };

export default async function LembretesPage({ searchParams }: PageProps<"/admin/lembretes">) {
  const [{ semana }, settings] = await Promise.all([searchParams, getSettings()]);
  const today = todayInTz(settings.timezone);
  const pedida = typeof semana === "string" && isValidDate(semana) ? semana : defaultReminderWeek(today);
  const from = addDays(pedida, -((weekdayOf(pedida) + 6) % 7)); // sempre a segunda-feira
  const to = addDays(from, 7);
  const groups = groupWeeklyReminders(await listAppointments(`${from}T00:00`, `${to}T00:00`), nowInTz(settings.timezone));
  const faltam = groups.filter((g) => !g.enviado).length;

  return (
    <>
      <MensagensAbas ativa="semana" />
      <PageTitle
        title="Lembretes da semana"
        subtitle={`Uma mensagem por cliente com todos os horários dela. ${
          groups.length === 0 ? "" : faltam === 0 ? "Todas avisadas." : `Faltam ${faltam} de ${groups.length}.`
        }`}
      >
        <div className="flex items-center gap-1">
          <Link href={`/admin/lembretes?semana=${addDays(from, -7)}`} className={btn("outline", "sm", "px-2.5")} aria-label="Semana anterior">
            <ChevronLeft className="size-4" />
          </Link>
          <span className="px-2 text-sm font-medium">
            {formatDateShort(from)} a {formatDateShort(addDays(to, -1))}
          </span>
          <Link href={`/admin/lembretes?semana=${to}`} className={btn("outline", "sm", "px-2.5")} aria-label="Próxima semana">
            <ChevronRight className="size-4" />
          </Link>
        </div>
      </PageTitle>

      {groups.length === 0 ? (
        <Card className="text-center text-muted">Nenhum horário marcado nesta semana para lembrar.</Card>
      ) : (
        <ul className="space-y-3">
          {groups.map((g) => {
            const texto = weeklyMessage({ template: settings.msg_semana, nome: g.nome, itens: g.itens, local: settings.endereco });
            return (
              <li key={g.clienteId} className={`rounded-2xl border bg-surface p-4 ${g.enviado ? "border-line opacity-70" : "border-primary/40"}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link href={`/admin/clientes/${g.clienteId}`} className="-my-2 inline-block py-2 font-semibold hover:underline">
                      {g.nome}
                    </Link>
                    <span className="text-sm text-muted"> · {formatPhone(g.whatsapp)}</span>
                    <ul className="mt-1 text-sm text-muted">
                      {g.itens.map((a) => (
                        <li key={a.id}>
                          {capitalize(formatDateLong(a.starts_at.slice(0, 10)))}, {timePart(a.starts_at)} – {a.servico_nome}
                        </li>
                      ))}
                    </ul>
                  </div>
                  {g.enviado && (
                    <span className="flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
                      <Check className="size-3.5" /> Enviado
                    </span>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <a href={whatsappLink(g.whatsapp, texto)} target="_blank" rel="noopener noreferrer" className={btn("whatsapp", "sm")}>
                    <MessageCircle className="size-4" /> Abrir no WhatsApp
                  </a>
                  <CopiarMensagem texto={texto} />
                  <ActionForm action={markReminders}>
                    {g.itens.map((a) => (
                      <input key={a.id} type="hidden" name="ids" value={a.id} />
                    ))}
                    <input type="hidden" name="sent" value={g.enviado ? "0" : "1"} />
                    <SubmitButton variant={g.enviado ? "ghost" : "outline"} size="sm">
                      {g.enviado ? "Desmarcar" : "Marcar como enviado"}
                    </SubmitButton>
                  </ActionForm>
                </div>
                <details className="mt-2 text-sm">
                  <summary className="-my-2 cursor-pointer py-2 text-muted">Ver a mensagem</summary>
                  <p className="mt-2 whitespace-pre-line rounded-xl bg-surface-2 p-3">{texto}</p>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
