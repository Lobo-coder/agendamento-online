import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, CalendarPlus, HandCoins, MessageCircle, PackageOpen, Pencil, Repeat, UserX, Wallet } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { Card, Label, PageTitle } from "@/components/admin/page-title";
import { BillingButton, FinChip, PayButton } from "@/components/admin/finance-ui";
import { STATUS } from "@/components/admin/status";
import { btn, inputClass } from "@/components/ui/button";
import { getClient, getSettings, listClientAppointments, listFechamentos, listRecurrences } from "@/lib/data";
import {
  BILLING_LABEL,
  HISTORY_OPTIONS,
  PERIOD_OPTIONS,
  buildPackages,
  inRange,
  matchesHistory,
  packageTitle,
  periodRange,
  summarize,
  type HistoryFilter,
  type PeriodPreset,
} from "@/lib/finance";
import { formatMoney, formatPhone, whatsappLink } from "@/lib/format";
import { statementMessage } from "@/lib/messages";
import { describeRecurrence } from "@/lib/recurrence";
import { capitalize, formatDateLong, formatDateShort, nowInTz, timePart } from "@/lib/time";
import { closeClientPackage, endFixedClient, payPackage, removeClient, saveClient, undoPackage } from "../../actions";

export const metadata: Metadata = { title: "Cliente" };

function Fact({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 break-words font-semibold">{children}</dd>
    </div>
  );
}

function Stat({ icon: Icon, label, value, hint }: { icon: typeof Wallet; label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="flex items-center gap-2 text-sm text-muted">
        <Icon className="size-4" /> {label}
      </p>
      <p className="mt-1 font-display text-2xl font-semibold">{value}</p>
      <p className="text-xs text-muted">{hint}</p>
    </div>
  );
}

export default async function ClientePage({ params, searchParams }: PageProps<"/admin/clientes/[id]">) {
  const [{ id }, { periodo, tipo }, settings] = await Promise.all([params, searchParams, getSettings()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const now = nowInTz(settings.timezone);
  const [client, history, regras, fechamentos] = await Promise.all([
    getClient(id, now),
    listClientAppointments(id),
    listRecurrences(id, now),
    listFechamentos(id),
  ]);
  if (!client) notFound();
  const primeiroNome = client.nome.split(" ")[0];
  const money = summarize(history, now);
  const pacotes = buildPackages(history, fechamentos, now);
  const temPacote = client.cobranca_padrao === "pacote" || history.some((a) => a.cobranca === "pacote") || fechamentos.length > 0;
  // Filtros do histórico (?periodo=…&tipo=…)
  const p: PeriodPreset = PERIOD_OPTIONS.some((o) => o.value === periodo) ? (periodo as PeriodPreset) : "tudo";
  const t: HistoryFilter = HISTORY_OPTIONS.some((o) => o.value === tipo) ? (tipo as HistoryFilter) : "todos";
  const range = periodRange(p, now.slice(0, 10));
  const filtrado = history.filter((a) => inRange(a.starts_at, range) && matchesHistory(a, t));
  const zap = (texto: string) => whatsappLink(client.whatsapp, texto);

  return (
    <>
      <Link href="/admin/clientes" className="mb-2 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Todas as clientes
      </Link>
      <PageTitle title={client.nome}>
        <div className="flex flex-wrap gap-2">
          <a href={whatsappLink(client.whatsapp)} target="_blank" rel="noopener noreferrer" className={btn("whatsapp", "sm")}>
            <MessageCircle className="size-4" /> WhatsApp
          </a>
          <Link href={`/admin/agenda?cliente=${client.id}#novo`} className={btn("outline", "sm")}>
            <CalendarPlus className="size-4" /> Novo agendamento
          </Link>
        </div>
      </PageTitle>

      <Card className="mb-6">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-3">
          <Fact label="WhatsApp">{formatPhone(client.whatsapp)}</Fact>
          <Fact label="E-mail">{client.email ?? <span className="font-normal text-muted">Não informado</span>}</Fact>
          <Fact label="Cliente desde">{formatDateShort(client.criado_em)}/{client.criado_em.slice(0, 4)}</Fact>
          <Fact label="Cobrança" className="col-span-2 lg:col-span-1">
            {BILLING_LABEL[client.cobranca_padrao]}
          </Fact>
          <Fact label="Serviço mais usado" className="col-span-2">
            {client.servico_mais_usado ?? <span className="font-normal text-muted">Ainda sem atendimentos</span>}
          </Fact>
          <Fact label="Observações" className="col-span-2 lg:col-span-3">
            {client.observacoes ? (
              <span className="whitespace-pre-line font-normal">{client.observacoes}</span>
            ) : (
              <span className="font-normal text-muted">Nenhuma. Use “Editar dados” para anotar preferências e cuidados.</span>
            )}
          </Fact>
        </dl>
      </Card>

      <section className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={`Resumo de ${primeiroNome}`}>
        <Stat
          icon={CalendarClock}
          label="Próximo horário"
          value={client.proximo ? formatDateShort(client.proximo.slice(0, 10)) : "—"}
          hint={client.proximo ? `às ${timePart(client.proximo)}` : "Nenhum marcado"}
        />
        <Stat
          icon={Wallet}
          label="Total gasto"
          value={formatMoney(money.total_centavos)}
          hint={`${money.atendimentos} ${money.atendimentos === 1 ? "atendimento realizado" : "atendimentos realizados"}`}
        />
        <Stat
          icon={HandCoins}
          label="A receber"
          value={formatMoney(money.pendente_centavos)}
          hint={money.pendente_centavos > 0 ? `${formatMoney(money.pago_centavos)} já pago` : "Tudo pago"}
        />
        <Stat
          icon={UserX}
          label="Faltas"
          value={String(client.faltas)}
          hint={client.faltas === 1 ? "vez" : "vezes"}
        />
      </section>

      {regras.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 flex items-center gap-2 text-2xl font-semibold">
            <Repeat className="size-5 text-primary" /> Cliente fixa
          </h2>
          <ul className="space-y-2">
            {regras.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 text-sm">
                <span>
                  <span className="font-semibold">{describeRecurrence(r)}</span>
                  <span className="block text-muted">
                    {r.servico_nome} · {formatMoney(r.preco_centavos)} · {r.proximos} {r.proximos === 1 ? "horário marcado" : "horários marcados"} até{" "}
                    {formatDateShort(r.ate)}
                  </span>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/clientes/${id}/recorrencia/${r.id}`} className={btn("outline", "sm")}>
                    Editar recorrência
                  </Link>
                  <ActionForm
                    action={endFixedClient}
                    confirm={`Encerrar esta cliente fixa? Os ${r.proximos} horários que ainda vão acontecer serão cancelados.`}
                  >
                    <input type="hidden" name="id" value={r.id} />
                    <SubmitButton variant="outline" size="sm">
                      Encerrar
                    </SubmitButton>
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {temPacote && (
        <section className="mb-8">
          <h2 className="mb-3 flex items-center gap-2 text-2xl font-semibold">
            <PackageOpen className="size-5 text-primary" /> Pacote
          </h2>
          <div className="rounded-2xl border border-line bg-surface p-4 text-sm">
            <p className="font-semibold">
              Fechamento atual: {formatMoney(pacotes.atual_total_centavos)}
              <span className="font-normal text-muted">
                {" "}
                · {pacotes.atual.length} {pacotes.atual.length === 1 ? "atendimento realizado" : "atendimentos realizados"}
                {pacotes.previstos.length > 0 && ` · mais ${pacotes.previstos.length} marcado(s), que entram depois de realizados`}
              </span>
            </p>
            {pacotes.atual.length > 0 && (
              <ul className="mt-2 text-muted">
                {pacotes.atual.map((a) => (
                  <li key={a.id}>
                    {formatDateShort(a.starts_at.slice(0, 10))} – {a.servico_nome}: {formatMoney(a.preco_centavos)}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {pacotes.atual.length > 0 && (
                <>
                  <ActionForm action={closeClientPackage} confirm={`Fazer o fechamento de ${formatMoney(pacotes.atual_total_centavos)}?`}>
                    <input type="hidden" name="clienteId" value={client.id} />
                    <SubmitButton size="sm">Fazer fechamento</SubmitButton>
                  </ActionForm>
                  <a
                    href={zap(
                      statementMessage({
                        nome: client.nome,
                        titulo: packageTitle(pacotes.atual),
                        itens: pacotes.atual,
                        totalCentavos: pacotes.atual_total_centavos,
                        negocio: settings.nome_negocio,
                        previa: true,
                      }),
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={btn("whatsapp", "sm")}
                  >
                    <MessageCircle className="size-4" /> Enviar resumo
                  </a>
                </>
              )}
            </div>
          </div>
          {pacotes.fechados.length > 0 && (
            <ul className="mt-3 space-y-2">
              {pacotes.fechados.map((f) => (
                <li key={f.fechamento.id} className="rounded-2xl border border-line bg-surface p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">
                      {f.fechamento.titulo} · {formatMoney(f.total_centavos)}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${f.pago ? "bg-success-soft text-success" : "bg-warn-soft text-warn"}`}>
                      {f.pago ? `Pago em ${formatDateShort(f.fechamento.pago_em!.slice(0, 10))}` : "A receber"}
                    </span>
                  </div>
                  <p className="mt-1 text-muted">
                    {f.itens.length} {f.itens.length === 1 ? "atendimento" : "atendimentos"}: {f.itens.map((a) => formatDateShort(a.starts_at.slice(0, 10))).join(", ")}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <ActionForm action={payPackage}>
                      <input type="hidden" name="id" value={f.fechamento.id} />
                      <input type="hidden" name="paid" value={f.pago ? "0" : "1"} />
                      <SubmitButton variant={f.pago ? "ghost" : "outline"} size="sm">
                        {f.pago ? "Desmarcar pagamento" : "Marcar como pago"}
                      </SubmitButton>
                    </ActionForm>
                    <a
                      href={zap(
                        statementMessage({
                          nome: client.nome,
                          titulo: f.fechamento.titulo,
                          itens: f.itens,
                          totalCentavos: f.total_centavos,
                          negocio: settings.nome_negocio,
                          pago: f.pago,
                        }),
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={btn("whatsapp", "sm")}
                    >
                      <MessageCircle className="size-4" /> {f.pago ? "Enviar recibo" : "Enviar fechamento"}
                    </a>
                    {!f.pago && (
                      <ActionForm action={undoPackage} confirm="Desfazer este fechamento? Os atendimentos voltam a ficar em aberto (nada é apagado).">
                        <input type="hidden" name="id" value={f.fechamento.id} />
                        <SubmitButton variant="ghost" size="sm">
                          Desfazer
                        </SubmitButton>
                      </ActionForm>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <h2 className="mb-3 text-2xl font-semibold">Histórico</h2>
      <form className="mb-3 flex flex-wrap gap-2">
        <select name="periodo" defaultValue={p} aria-label="Período" className={`${inputClass} w-auto`}>
          {PERIOD_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select name="tipo" defaultValue={t} aria-label="Tipo" className={`${inputClass} w-auto`}>
          {HISTORY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <button type="submit" className={btn("outline", "md")}>
          Filtrar
        </button>
      </form>
      {filtrado.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-muted">
          {history.length === 0 ? "Nenhum agendamento ainda." : "Nenhum atendimento com esse filtro."}
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {filtrado.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
              <Link href={`/admin/agenda?data=${a.starts_at.slice(0, 10)}`} className="w-44 shrink-0 font-medium hover:underline">
                {capitalize(formatDateLong(a.starts_at.slice(0, 10)))}, {timePart(a.starts_at)}
              </Link>
              <span className="flex-1 text-muted">
                {a.servico_nome} · {formatMoney(a.preco_centavos)}
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                <FinChip a={a} now={now} />
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS[a.status].className}`}>{STATUS[a.status].label}</span>
              </span>
              <span className="flex w-full flex-wrap gap-1 sm:w-auto">
                <PayButton a={a} />
                <BillingButton a={a} />
              </span>
            </li>
          ))}
        </ul>
      )}

      <details className="group mt-8 rounded-2xl border border-line bg-surface">
        <summary className="flex cursor-pointer list-none items-center gap-2 p-5 font-semibold">
          <Pencil className="size-4" /> Editar dados
        </summary>
        <ActionForm action={saveClient} className="grid gap-4 border-t border-line p-5 sm:grid-cols-2">
          <input type="hidden" name="id" value={client.id} />
          <Label text="Nome">
            <input name="nome" required minLength={2} maxLength={80} defaultValue={client.nome} className={inputClass} />
          </Label>
          <Label text="WhatsApp">
            <input name="whatsapp" type="tel" required defaultValue={formatPhone(client.whatsapp)} className={inputClass} />
          </Label>
          <Label text="E-mail (opcional)" className="sm:col-span-2">
            <input name="email" type="email" maxLength={120} defaultValue={client.email ?? ""} className={inputClass} />
          </Label>
          <Label text="Cobrança dos próximos atendimentos" className="sm:col-span-2">
            <select name="cobranca_padrao" defaultValue={client.cobranca_padrao} className={inputClass}>
              <option value="avulso">{BILLING_LABEL.avulso}</option>
              <option value="pacote">{BILLING_LABEL.pacote}</option>
            </select>
          </Label>
          <Label text="Observações (só você vê: preferências, cuidados, alergias)" className="sm:col-span-2">
            <textarea name="observacoes" rows={4} maxLength={1000} defaultValue={client.observacoes} className={inputClass} />
          </Label>
          <div className="sm:col-span-2">
            <SubmitButton>Salvar</SubmitButton>
          </div>
        </ActionForm>
      </details>

      <ActionForm
        action={removeClient}
        confirm={`Apagar ${client.nome}? Some o nome, o WhatsApp, as observações e TODOS os agendamentos dela. Não dá para desfazer.`}
        className="mt-6"
      >
        <input type="hidden" name="id" value={client.id} />
        <SubmitButton variant="danger" size="sm">
          Apagar cliente e histórico (LGPD)
        </SubmitButton>
      </ActionForm>
    </>
  );
}
