import Link from "next/link";
import { ChevronLeft, ChevronRight, MessageCircle, Pencil, Plus } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { ClientPicker } from "@/components/admin/client-picker";
import { DataHorario } from "@/components/admin/data-horario";
import { FinChip, PayButton } from "@/components/admin/finance-ui";
import { Card, Label, PageTitle } from "@/components/admin/page-title";
import { STATUS } from "@/components/admin/status";
import { btn, inputClass } from "@/components/ui/button";
import { getClient, getSettings, listAllServices, listAppointments, listBlocks, listClients, listResources, purgeOldData } from "@/lib/data";
import { formatMoney, formatPhone, phonePlaceholder, whatsappLink } from "@/lib/format";
import { fillMessage } from "@/lib/messages";
import { FREQUENCIES, HORIZONS } from "@/lib/recurrence";
import {
  WEEKDAYS_SHORT,
  addDays,
  addMonths,
  capitalize,
  daysInMonth,
  formatDateLong,
  formatDateShort,
  formatMonthYear,
  isValidDate,
  nowInTz,
  startOfMonth,
  timePart,
  todayInTz,
  weekdayOf,
} from "@/lib/time";
import type { Appointment, AppointmentStatus } from "@/lib/types";
import { changeStatus, createManualBooking, forgetClient } from "../actions";

type Visao = "dia" | "semana" | "mes";

/** Segunda-feira da semana da data (a semana da agenda começa na segunda). */
const mondayOf = (d: string) => addDays(d, -((weekdayOf(d) + 6) % 7));
const isActive = (a: Appointment) => a.status === "agendado" || a.status === "concluido";
const totalOf = (list: Appointment[]) => list.filter(isActive).reduce((sum, a) => sum + a.preco_centavos, 0);

export default async function AgendaPage({ searchParams }: PageProps<"/admin/agenda">) {
  const [{ data, cliente, visao: v, novo }, settings] = await Promise.all([searchParams, getSettings()]);
  const today = todayInTz(settings.timezone);
  const date = typeof data === "string" && isValidDate(data) ? data : today;
  const visao: Visao = v === "semana" || v === "mes" ? v : "dia";
  // Período mostrado: o dia, a semana (segunda a domingo) ou o mês da data.
  const [from, to] =
    visao === "dia"
      ? [date, addDays(date, 1)]
      : visao === "semana"
        ? [mondayOf(date), addDays(mondayOf(date), 7)]
        : [startOfMonth(date), addMonths(startOfMonth(date), 1)];
  const step = (n: number) => (visao === "dia" ? addDays(date, n) : visao === "semana" ? addDays(date, 7 * n) : addMonths(startOfMonth(date), n));
  const href = (d: string, vv: Visao = visao) => `/admin/agenda?${vv === "dia" ? "" : `visao=${vv}&`}data=${d}`;
  // Prazo de retenção da LGPD: o histórico velho some sozinho sempre que o painel abre.
  await purgeOldData();
  const now = nowInTz(settings.timezone);
  // "Novo agendamento" na ficha da cliente chega aqui com ?cliente=<id>: o formulário já vem preenchido.
  const prefillId = typeof cliente === "string" && /^[0-9a-f-]{36}$/i.test(cliente) ? cliente : null;
  const [appointments, blocks, services, resources, clients, prefill] = await Promise.all([
    listAppointments(`${from}T00:00`, `${to}T00:00`),
    visao === "dia" ? listBlocks(`${from}T00:00`, `${to}T00:00`) : [],
    listAllServices(),
    listResources(),
    listClients(now),
    prefillId ? getClient(prefillId, now) : null,
  ]);
  const showResource = resources.length > 1;
  const active = appointments.filter(isActive);
  const title =
    visao === "dia"
      ? capitalize(formatDateLong(date))
      : visao === "semana"
        ? `Semana de ${formatDateShort(from)} a ${formatDateShort(addDays(to, -1))}`
        : capitalize(formatMonthYear(from));
  const isCurrent = visao === "dia" ? date === today : today >= from && today < to;

  return (
    <>
      <nav aria-label="Visão da agenda" className="mb-4 inline-flex rounded-full border border-line bg-surface p-1 text-sm">
        {(["dia", "semana", "mes"] as const).map((vv) => (
          <Link
            key={vv}
            href={href(date, vv)}
            aria-current={vv === visao ? "page" : undefined}
            className={`inline-flex min-h-10 items-center rounded-full px-4 py-1.5 font-medium ${vv === visao ? "bg-primary text-white" : "text-muted hover:text-ink"}`}
          >
            {vv === "dia" ? "Dia" : vv === "semana" ? "Semana" : "Mês"}
          </Link>
        ))}
      </nav>

      <PageTitle title={title} subtitle={`${active.length} ${active.length === 1 ? "atendimento" : "atendimentos"} · ${formatMoney(totalOf(active))}`}>
        <div className="flex items-center gap-1">
          <Link href={href(step(-1))} className={btn("outline", "sm", "px-2.5")} aria-label="Anterior">
            <ChevronLeft className="size-4" />
          </Link>
          {!isCurrent && (
            <Link href={href(today)} className={btn("outline", "sm")}>
              Hoje
            </Link>
          )}
          <Link href={href(step(1))} className={btn("outline", "sm", "px-2.5")} aria-label="Próximo">
            <ChevronRight className="size-4" />
          </Link>
          <form action="/admin/agenda" className="ml-1">
            {visao !== "dia" && <input type="hidden" name="visao" value={visao} />}
            <input type="date" name="data" defaultValue={date} className={`${inputClass} h-9 py-0`} aria-label="Ir para a data" />
          </form>
        </div>
      </PageTitle>

      {visao === "semana" && <WeekView from={from} today={today} appointments={appointments} />}
      {visao === "mes" && <MonthView month={from} today={today} appointments={appointments} />}

      {visao === "dia" && blocks.length > 0 && (
        <ul className="mb-4 space-y-2">
          {blocks.map((b) => (
            <li key={b.id} className="rounded-xl bg-warn-soft px-4 py-2.5 text-sm text-warn">
              Bloqueado{showResource && ` (${b.recurso_id ? resources.find((r) => r.id === b.recurso_id)?.nome : "todos"})`} {b.inicio.slice(0, 10) < date ? "desde antes" : `das ${timePart(b.inicio)}`}{" "}
              {b.fim.slice(0, 10) > date ? "até o fim do dia" : `às ${timePart(b.fim)}`}
              {b.motivo && ` · ${b.motivo}`}
            </li>
          ))}
        </ul>
      )}

      {visao === "dia" &&
        (appointments.length === 0 ? (
          <Card className="text-center text-muted">Nenhum agendamento neste dia.</Card>
        ) : (
          <ul className="space-y-3">
            {appointments.map((a) => (
              <AppointmentCard key={a.id} a={a} now={now} reminderTemplate={settings.msg_lembrete} showResource={showResource} />
            ))}
          </ul>
        ))}

      <details id="novo" open={Boolean(prefill) || novo === "1"} className="group mt-8 rounded-2xl border border-line bg-surface">
        <summary className="flex cursor-pointer list-none items-center gap-2 p-5 font-semibold">
          <Plus className="size-4 transition group-open:rotate-45" /> Novo agendamento (cliente que marcou por fora)
        </summary>
        <ActionForm action={createManualBooking} className="grid gap-4 border-t border-line p-5 sm:grid-cols-2">
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-sm font-medium">Serviços (um ou mais; a duração é a soma)</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {services
                .filter((s) => s.ativo)
                .map((s) => (
                  <label key={s.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-line p-3 text-sm has-checked:border-primary">
                    <input type="checkbox" name="servicoIds" value={s.id} className="size-4 accent-primary" />
                    <span className="flex-1">{s.nome}</span>
                    <span className="text-muted">
                      {s.duracao_minutos} min · {formatMoney(s.preco_centavos)}
                    </span>
                  </label>
                ))}
            </div>
          </fieldset>
          <DataHorario defaultDate={date} />
          <ClientPicker clients={clients} initial={prefill} phonePlaceholder={phonePlaceholder(settings.whatsapp)} />
          <Label text="Observação" className="sm:col-span-2">
            <input name="observacao" maxLength={500} className={inputClass} />
          </Label>
          <fieldset className="grid gap-3 rounded-xl border border-line p-4 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-sm font-medium">Cliente fixa (opcional)</legend>
            <Label text="Repetir">
              <select name="frequencia" defaultValue="" className={inputClass}>
                <option value="">Não repetir</option>
                {FREQUENCIES.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </Label>
            <Label text="Por quanto tempo">
              <select name="horizonte" defaultValue="2m" className={inputClass}>
                {HORIZONS.map((h) => (
                  <option key={h.value} value={h.value}>
                    {h.label}
                  </option>
                ))}
              </select>
            </Label>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="pular" className="size-4 accent-primary" /> Pular as datas que não cabem (e criar as outras)
            </label>
            <p className="text-xs text-muted sm:col-span-2">
              A data e o horário acima são os do primeiro atendimento; o dia da semana se repete. Se alguma data não couber,
              nada é criado e a lista aparece aqui embaixo.
            </p>
          </fieldset>
          <div className="sm:col-span-2">
            <SubmitButton>Agendar</SubmitButton>
          </div>
        </ActionForm>
      </details>
    </>
  );
}

function AppointmentCard({ a, now, reminderTemplate, showResource }: { a: Appointment; now: string; reminderTemplate: string; showResource: boolean }) {
  const st = STATUS[a.status];
  const reminder = fillMessage(reminderTemplate, {
    nome: a.cliente_nome,
    servico: a.servico_nome,
    data: a.starts_at.slice(0, 10),
    horario: timePart(a.starts_at),
    precoCentavos: a.preco_centavos,
  });
  const faded = a.status === "cancelado" || a.status === "faltou";

  return (
    <li className={`rounded-2xl border border-line bg-surface p-4 ${faded ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-4">
          <div className="text-center">
            <p className="font-display text-xl font-semibold">{timePart(a.starts_at)}</p>
            <p className="text-xs text-muted">até {timePart(a.ends_at)}</p>
          </div>
          <div>
            <p className="font-semibold">
              <Link href={`/admin/clientes/${a.cliente_id}`} className="hover:underline">
                {a.cliente_nome}
              </Link>
              {a.recorrencia_id && <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">Fixa</span>}
              {showResource && <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-muted">{a.recurso_nome}</span>}
            </p>
            <p className="text-sm text-muted">
              {a.servico_nome} · {formatMoney(a.preco_centavos)}
            </p>
            <p className="text-xs text-muted">
              {formatPhone(a.cliente_whatsapp)} · {a.origem === "site" ? "pelo site" : "pelo painel"}
            </p>
            {a.observacao && <p className="mt-1 text-sm italic text-muted">“{a.observacao}”</p>}
          </div>
        </div>
        <span className="flex items-center gap-1.5">
          <FinChip a={a} now={now} />
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${st.className}`}>{st.label}</span>
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
        <Link href={`/admin/agendamentos/${a.id}`} className={btn("outline", "sm")}>
          <Pencil className="size-4" /> Editar
        </Link>
        <PayButton a={a} />
        {a.status === "agendado" && (
          <a href={whatsappLink(a.cliente_whatsapp, reminder)} target="_blank" rel="noopener noreferrer" className={btn("whatsapp", "sm")}>
            <MessageCircle className="size-4" /> Lembrete
          </a>
        )}
        {a.status === "agendado" ? (
          <>
            <StatusButton id={a.id} status="concluido" label="Concluído" />
            <StatusButton id={a.id} status="faltou" label="Faltou" />
            <StatusButton id={a.id} status="cancelado" label="Cancelar" confirm="Cancelar este agendamento? O horário volta a ficar livre no site." danger />
          </>
        ) : (
          <>
            <StatusButton id={a.id} status="agendado" label="Voltar para agendado" />
            <ActionForm
              action={forgetClient}
              confirm={`Apagar os dados de ${a.cliente_nome}? Some o nome, o WhatsApp e TODOS os agendamentos dessa pessoa. Não dá para desfazer.`}
              className="ml-auto"
            >
              <input type="hidden" name="id" value={a.id} />
              <SubmitButton variant="ghost" size="sm">
                Apagar dados
              </SubmitButton>
            </ActionForm>
          </>
        )}
      </div>
    </li>
  );
}

function StatusButton({
  id,
  status,
  label,
  confirm,
  danger,
}: {
  id: string;
  status: AppointmentStatus;
  label: string;
  confirm?: string;
  danger?: boolean;
}) {
  return (
    <ActionForm action={changeStatus} confirm={confirm}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <SubmitButton variant={danger ? "danger" : "outline"} size="sm">
        {label}
      </SubmitButton>
    </ActionForm>
  );
}

/** Semana de segunda a domingo: cada dia com os horários (toque no dia para abrir a agenda dele). */
function WeekView({ from, today, appointments }: { from: string; today: string; appointments: Appointment[] }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  return (
    <div className="grid gap-3 lg:grid-cols-7">
      {days.map((d) => {
        const list = appointments.filter((a) => a.starts_at.startsWith(d));
        return (
          <section key={d} className={`rounded-2xl border bg-surface p-3 ${d === today ? "border-primary" : "border-line"}`}>
            <Link href={`/admin/agenda?data=${d}`} className="flex items-baseline justify-between gap-2 hover:text-primary lg:block">
              <span className="font-semibold">
                {WEEKDAYS_SHORT[weekdayOf(d)]} {formatDateShort(d)}
              </span>
              <span className="block text-xs text-muted">
                {list.filter(isActive).length} · {formatMoney(totalOf(list))}
              </span>
            </Link>
            <ul className="mt-2 space-y-1.5">
              {list.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/admin/agendamentos/${a.id}`}
                    className={`block rounded-lg border-l-4 bg-surface-2 px-2 py-1.5 text-xs hover:bg-primary-soft ${
                      a.status === "concluido" ? "border-success" : a.status === "agendado" ? "border-primary" : "border-line opacity-60"
                    }`}
                  >
                    <span className="font-semibold">{timePart(a.starts_at)}</span> {a.cliente_nome}
                    {a.recorrencia_id && <span className="text-primary"> · fixa</span>}
                    <span className="block truncate text-muted">{a.servico_nome}</span>
                  </Link>
                </li>
              ))}
              {list.length === 0 && <li className="text-xs text-muted">Livre</li>}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Mês em calendário: quantos atendimentos e quanto em cada dia (toque no dia para abrir a agenda dele). */
function MonthView({ month, today, appointments }: { month: string; today: string; appointments: Appointment[] }) {
  const lead = (weekdayOf(month) + 6) % 7; // casas vazias antes do dia 1 (semana começa na segunda)
  const days = Array.from({ length: daysInMonth(month) }, (_, i) => addDays(month, i));
  const header = [1, 2, 3, 4, 5, 6, 0].map((w) => WEEKDAYS_SHORT[w]);
  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted">
        {header.map((h) => (
          <span key={h} className="py-1">
            {h}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`v${i}`} />
        ))}
        {days.map((d) => {
          const list = appointments.filter((a) => a.starts_at.startsWith(d) && isActive(a));
          return (
            <Link
              key={d}
              href={`/admin/agenda?data=${d}`}
              className={`min-h-16 rounded-xl border p-1.5 text-left text-xs hover:border-primary sm:min-h-20 ${
                d === today ? "border-primary" : "border-line"
              } ${list.length ? "bg-primary-soft/60" : ""}`}
            >
              <span className="font-semibold">{Number(d.slice(8))}</span>
              {list.length > 0 && (
                <span className="mt-1 block leading-tight">
                  <span className="font-semibold text-primary">{list.length}</span>
                  <span className="hidden text-muted sm:block">{formatMoney(totalOf(list))}</span>
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
