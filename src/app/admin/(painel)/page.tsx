import Link from "next/link";
import { Ban, CalendarCheck, CalendarRange, Clock, Plus, Repeat, Wallet } from "lucide-react";
import { Card } from "@/components/admin/page-title";
import { STATUS } from "@/components/admin/status";
import { btn } from "@/components/ui/button";
import { requireAdmin } from "@/lib/admin";
import { getFreeWindowsToday } from "@/lib/booking";
import { getSettings, getSummary, listAppointments, listResources, purgeOldData, type Summary } from "@/lib/data";
import { formatMoney, formatPhone } from "@/lib/format";
import { addDays, addMonths, capitalize, formatDateLong, formatDateShort, formatMonthYear, nowInTz, startOfMonth, timePart, todayInTz, weekdayOf, WEEKDAYS_SHORT } from "@/lib/time";
import type { Appointment } from "@/lib/types";

/**
 * Painel (início): o resumo do dia. Saudação, os números de hoje/semana/mês, os atendimentos de hoje,
 * os horários que ainda estão livres hoje e os próximos agendamentos. A agenda completa (dia, semana, mês e
 * o formulário de novo agendamento) fica em /admin/agenda.
 */

/** Segunda-feira da semana da data (a semana do painel começa na segunda). */
const mondayOf = (d: string) => addDays(d, -((weekdayOf(d) + 6) % 7));
const atendimentos = (n: number) => `${n} ${n === 1 ? "atendimento" : "atendimentos"}`;
const isActive = (a: Appointment) => a.status === "agendado" || a.status === "concluido";

function saudacao(now: string) {
  const h = Number(now.slice(11, 13));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

/** "Maria Silva" → "Maria"; o login de demonstração não tem nome de gente. */
const primeiroNome = (name: string | null | undefined) => (name && name !== "Demonstração" ? name.trim().split(/\s+/)[0] : null);

export default async function PainelPage() {
  const [user, settings] = await Promise.all([requireAdmin(), getSettings()]);
  // Prazo de retenção da LGPD: o histórico velho some sozinho sempre que o painel abre.
  await purgeOldData();
  const now = nowInTz(settings.timezone);
  const today = todayInTz(settings.timezone);
  const monthStart = startOfMonth(today);
  const [summary, hoje, proximos, livres, resources] = await Promise.all([
    getSummary({ today, weekStart: mondayOf(today), monthStart, monthEnd: addMonths(monthStart, 1) }),
    listAppointments(`${today}T00:00`, `${addDays(today, 1)}T00:00`),
    listAppointments(now, `${addDays(today, 15)}T00:00`),
    getFreeWindowsToday(today),
    listResources(),
  ]);
  const showResource = resources.length > 1;
  const deHoje = hoje.filter(isActive);
  const seguintes = proximos.filter((a) => a.status === "agendado").slice(0, 6);
  const proxima = deHoje.find((a) => a.starts_at >= now && a.status === "agendado");
  const nome = primeiroNome(user.name);

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-semibold">
            {saudacao(now)}
            {nome && `, ${nome}`}
          </h1>
          <p className="mt-1.5 text-muted">{capitalize(formatDateLong(today))}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/agenda?novo=1#novo" className={btn("primary", "md")}>
            <Plus className="size-4" /> Novo agendamento
          </Link>
          <Link href="/admin/horarios#bloqueios" className={btn("outline", "md")}>
            <Ban className="size-4" /> Bloquear horário
          </Link>
        </div>
      </div>

      <Resumo s={summary} proxima={proxima} month={formatMonthYear(today)} rotulo={settings.rotulo_recurso} />

      <div className="mt-10 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        <section aria-labelledby="hoje">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 id="hoje" className="text-2xl font-semibold">
              Atendimentos de hoje
            </h2>
            <Link href="/admin/agenda" className="text-sm font-medium text-primary hover:underline">
              Ver agenda
            </Link>
          </div>
          {hoje.length === 0 ? (
            <Card className="text-center text-muted">Nenhum atendimento hoje.</Card>
          ) : (
            <ul className="space-y-3">
              {hoje.map((a) => (
                <Atendimento key={a.id} a={a} showResource={showResource} />
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-10">
          <section aria-labelledby="livres">
            <h2 id="livres" className="mb-4 text-2xl font-semibold">
              Horários livres hoje
            </h2>
            <Card>
              {livres.length === 0 ? (
                <p className="text-sm text-muted">Nenhum horário livre no resto do dia.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {livres.map(([de, ate]) => (
                    <li key={de} className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1.5 text-sm font-medium text-success">
                      <Clock className="size-3.5" /> {de} – {ate}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>

          <section aria-labelledby="proximos">
            <h2 id="proximos" className="mb-4 text-2xl font-semibold">
              Próximos agendamentos
            </h2>
            {seguintes.length === 0 ? (
              <Card className="text-center text-muted">Nada marcado para os próximos dias.</Card>
            ) : (
              <ul className="space-y-3">
                {seguintes.map((a) => {
                  const dia = a.starts_at.slice(0, 10);
                  return (
                    <li key={a.id}>
                      <Link
                        href={`/admin/agendamentos/${a.id}`}
                        className="flex gap-4 rounded-2xl border border-line bg-surface p-4 transition hover:border-primary/40"
                      >
                        <span className="w-20 shrink-0 border-r border-line pr-3">
                          <span className="block whitespace-nowrap text-[11px] font-semibold uppercase text-muted">
                            {WEEKDAYS_SHORT[weekdayOf(dia)]} {formatDateShort(dia)}
                          </span>
                          <span className="block font-display text-lg">{timePart(a.starts_at)}</span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="truncate font-medium">{a.cliente_nome}</span>
                            <span className="shrink-0 font-display">{formatMoney(a.preco_centavos)}</span>
                          </span>
                          <span className="block truncate text-sm text-muted">
                            {a.servico_nome}
                            {showResource && ` · ${a.recurso_nome}`}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function Resumo({ s, proxima, month, rotulo }: { s: Summary; proxima?: Appointment; month: string; rotulo: string }) {
  const cards = [
    {
      icon: CalendarCheck,
      label: "Hoje",
      value: String(s.hoje),
      hint: proxima ? `Próxima às ${timePart(proxima.starts_at)} · ${proxima.cliente_nome}` : s.hoje === 1 ? "atendimento" : "atendimentos",
      strong: true,
    },
    { icon: CalendarRange, label: "Nesta semana", value: String(s.semana), hint: s.semana === 1 ? "atendimento" : "atendimentos" },
    { icon: CalendarRange, label: "Neste mês", value: String(s.mes), hint: s.mes === 1 ? "atendimento" : "atendimentos" },
    { icon: Wallet, label: "Faturamento estimado", value: formatMoney(s.faturamento_mes), hint: `${formatMoney(s.concluido_mes)} já concluídos no mês` },
  ];
  return (
    <section aria-label="Resumo">
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(({ icon: Icon, label, value, hint, strong }) => (
          <li key={label} className={`rounded-2xl p-5 ${strong ? "bg-primary text-white" : "border border-line bg-surface"}`}>
            <span className={`inline-flex size-10 items-center justify-center rounded-xl ${strong ? "bg-white/15" : "bg-primary-soft text-primary"}`}>
              <Icon className="size-5" />
            </span>
            <p className={`mt-4 text-sm font-medium ${strong ? "text-white/85" : "text-muted"}`}>{label}</p>
            <p className="mt-1 font-display text-2xl font-semibold sm:text-3xl">{value}</p>
            <p className={`mt-1 text-xs ${strong ? "text-white/85" : "text-muted"}`}>{hint}</p>
          </li>
        ))}
      </ul>
      {s.por_recurso.length > 1 && (
        <div className="mt-3 rounded-2xl border border-line bg-surface p-4">
          <p className="text-sm font-medium text-muted">
            Por {rotulo.toLowerCase()} · {month}
          </p>
          <ul className="mt-2 divide-y divide-line text-sm">
            {s.por_recurso.map((r) => (
              <li key={r.nome} className="flex justify-between gap-3 py-2">
                <span className="font-medium">{r.nome}</span>
                <span className="text-muted">
                  {atendimentos(r.atendimentos)} · <span className="font-semibold text-ink">{formatMoney(r.total)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Atendimento({ a, showResource }: { a: Appointment; showResource: boolean }) {
  const st = STATUS[a.status];
  return (
    <li>
      <Link href={`/admin/agendamentos/${a.id}`} className="flex gap-4 rounded-2xl border border-line bg-surface p-4 transition hover:border-primary/40">
        <span className="w-16 shrink-0 border-r border-line pr-3">
          <span className="block font-display text-2xl">{timePart(a.starts_at)}</span>
          <span className="block text-xs text-muted">até {timePart(a.ends_at)}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate font-medium">{a.cliente_nome}</span>
            <span className="shrink-0 font-display text-lg">{formatMoney(a.preco_centavos)}</span>
          </span>
          <span className="block text-sm text-muted">
            {a.servico_nome}
            {showResource && ` · ${a.recurso_nome}`}
          </span>
          <span className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span className="flex items-center gap-3">
              {formatPhone(a.cliente_whatsapp)}
              {a.recorrencia_id && (
                <span className="inline-flex items-center gap-1 text-primary">
                  <Repeat className="size-3" /> Fixa
                </span>
              )}
            </span>
            <span className={`rounded-full px-2.5 py-0.5 font-medium ${st.className}`}>{st.label}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}
