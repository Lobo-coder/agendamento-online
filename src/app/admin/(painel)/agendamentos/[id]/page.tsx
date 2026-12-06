import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, NotebookPen, Repeat, Tag, UserRound } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { Card, Label, PageTitle } from "@/components/admin/page-title";
import { BillingButton, FinChip, PayButton } from "@/components/admin/finance-ui";
import { STATUS } from "@/components/admin/status";
import { inputClass } from "@/components/ui/button";
import { getSlotsForAppointment } from "@/lib/booking";
import { getAppointment, getRecurrence, getSettings, listAllServices, listClients } from "@/lib/data";
import { formatMoney, formatPhone } from "@/lib/format";
import { BILLING_LABEL } from "@/lib/finance";
import { describeRecurrence } from "@/lib/recurrence";
import { sumLines } from "@/lib/service-lines";
import { capitalize, formatDateLong, formatDuration, isValidDate, nowInTz, timePart } from "@/lib/time";
import { cancelFromHere, changeClient, changeServices, reschedule, rescheduleFromHere, saveNote } from "../../actions";

export const metadata: Metadata = { title: "Editar atendimento" };

function Section({ icon: Icon, title, children }: { icon: typeof Tag; title: string; children: React.ReactNode }) {
  return (
    <Card className="mb-4">
      <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold">
        <Icon className="size-5 text-primary" /> {title}
      </h2>
      {children}
    </Card>
  );
}

export default async function EditarAtendimentoPage({ params, searchParams }: PageProps<"/admin/agendamentos/[id]">) {
  const [{ id }, { data }, settings] = await Promise.all([params, searchParams, getSettings()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const a = await getAppointment(id);
  if (!a) notFound();
  const dia = a.starts_at.slice(0, 10);
  const remarcarDia = typeof data === "string" && isValidDate(data) ? data : dia;
  const [slots, services, clients, regra] = await Promise.all([
    getSlotsForAppointment(id, remarcarDia),
    listAllServices(),
    listClients(nowInTz(settings.timezone)),
    a.recorrencia_id ? getRecurrence(a.recorrencia_id, nowInTz(settings.timezone)) : null,
  ]);
  const naAgenda = new Set(a.servicos.map((l) => l.servico_id));
  // Serviços oferecidos: os ativos + os que o atendimento já tem (mesmo que desativados depois).
  const opcoes = services.filter((s) => s.ativo || naAgenda.has(s.id));
  const soma = sumLines(a.servicos).preco_centavos;
  const st = STATUS[a.status];

  return (
    <>
      <Link href={`/admin/agenda?data=${dia}`} className="mb-2 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Voltar para a agenda do dia
      </Link>
      <PageTitle
        title="Editar atendimento"
        subtitle={`${capitalize(formatDateLong(dia))}, ${timePart(a.starts_at)} às ${timePart(a.ends_at)}`}
      >
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${st.className}`}>{st.label}</span>
      </PageTitle>

      <Card className="mb-6 text-sm">
        <p>
          <Link href={`/admin/clientes/${a.cliente_id}`} className="font-semibold hover:underline">
            {a.cliente_nome}
          </Link>{" "}
          <span className="text-muted">· {formatPhone(a.cliente_whatsapp)}</span>
        </p>
        <p className="mt-1 text-muted">
          {a.servico_nome} · {formatDuration(a.duracao_minutos)} · {formatMoney(a.preco_centavos)}
          {a.preco_centavos !== soma && <> (soma dos serviços: {formatMoney(soma)})</>}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <span className="text-muted">
            {BILLING_LABEL[a.cobranca]}
            {a.fechamento_titulo && ` · ${a.fechamento_titulo}`}
          </span>
          <FinChip a={a} now={nowInTz(settings.timezone)} />
          <PayButton a={a} />
          <BillingButton a={a} />
        </div>
      </Card>

      {regra && (
        <Section icon={Repeat} title="Cliente fixa">
          <p className="text-sm">
            <span className="font-semibold">{describeRecurrence(regra)}</span>
            <span className="text-muted">
              {" "}
              · {regra.ativa ? `${regra.proximos} ${regra.proximos === 1 ? "horário à frente" : "horários à frente"}` : "encerrada"}
            </span>
          </p>
          <p className="mt-1 text-xs text-muted">
            As seções abaixo mudam só este atendimento. Para mudar este e os próximos da mesma cliente fixa, use aqui.
          </p>
          {regra.ativa && (
            <Link href={`/admin/clientes/${a.cliente_id}/recorrencia/${regra.id}`} className="mt-2 inline-block text-sm font-medium text-primary hover:underline">
              Editar recorrência (mudar a duração)
            </Link>
          )}
          {regra.ativa && a.status === "agendado" && (
            <>
              <ActionForm action={rescheduleFromHere} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <input type="hidden" name="id" value={a.id} />
                <Label text="Este e os próximos: nova data deste">
                  <input type="date" name="date" required defaultValue={dia} className={inputClass} />
                </Label>
                <Label text="Novo horário">
                  <input type="time" name="time" required defaultValue={timePart(a.starts_at)} className={inputClass} />
                </Label>
                <SubmitButton variant="outline">Remarcar a série</SubmitButton>
                <label className="flex items-center gap-2 text-sm sm:col-span-3">
                  <input type="checkbox" name="pular" className="size-4 accent-primary" /> Pular as que não cabem (e mover as outras)
                </label>
              </ActionForm>
              <ActionForm
                action={cancelFromHere}
                confirm="Cancelar este e todos os próximos horários desta cliente fixa? Os anteriores ficam no histórico."
                className="mt-3"
              >
                <input type="hidden" name="id" value={a.id} />
                <SubmitButton variant="danger" size="sm">
                  Cancelar este e os próximos
                </SubmitButton>
              </ActionForm>
            </>
          )}
        </Section>
      )}

      <Section icon={CalendarClock} title={regra ? "Remarcar só este" : "Remarcar"}>
        <form className="flex flex-wrap items-end gap-2">
          <Label text="Dia">
            <input type="date" name="data" defaultValue={remarcarDia} className={inputClass} />
          </Label>
          <button type="submit" className="h-11 rounded-full border border-line px-5 text-sm font-semibold hover:border-primary">
            Ver horários
          </button>
        </form>
        <p className="mt-4 text-sm text-muted">
          Horários livres em {capitalize(formatDateLong(remarcarDia))} para {formatDuration(a.duracao_minutos)}:
        </p>
        {slots.length === 0 ? (
          <p className="mt-2 text-sm">Nenhum horário livre nesse dia.</p>
        ) : (
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
            {slots.map((t) => (
              <ActionForm key={t} action={reschedule}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="date" value={remarcarDia} />
                <input type="hidden" name="time" value={t} />
                <button
                  type="submit"
                  aria-pressed={remarcarDia === dia && t === timePart(a.starts_at)}
                  className="min-h-11 w-full rounded-xl border border-line px-2 text-sm font-semibold hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-white"
                >
                  {t}
                </button>
              </ActionForm>
            ))}
          </div>
        )}
        <ActionForm action={reschedule} className="mt-5 flex flex-wrap items-end gap-2 border-t border-line pt-4">
          <input type="hidden" name="id" value={a.id} />
          <input type="hidden" name="date" value={remarcarDia} />
          <Label text="Encaixe em outro horário (fora da grade)">
            <input type="time" name="time" required className={inputClass} />
          </Label>
          <SubmitButton variant="outline">Remarcar</SubmitButton>
        </ActionForm>
      </Section>

      <Section icon={Tag} title="Serviços e valor">
        <ActionForm action={changeServices}>
          <input type="hidden" name="id" value={a.id} />
          <div className="grid gap-2 sm:grid-cols-2">
            {opcoes.map((s) => {
              const daEpoca = a.servicos.find((l) => l.servico_id === s.id);
              return (
                <label key={s.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-line p-3 text-sm has-checked:border-primary">
                  <input type="checkbox" name="servicoIds" value={s.id} defaultChecked={Boolean(daEpoca)} className="size-4 accent-primary" />
                  <span className="flex-1">
                    {s.nome}
                    {!s.ativo && <span className="text-muted"> (desativado)</span>}
                  </span>
                  <span className="text-muted">
                    {(daEpoca ?? s).duracao_minutos} min · {formatMoney((daEpoca ?? s).preco_centavos)}
                  </span>
                </label>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted">
            Os serviços que já estavam ficam com o preço da época. O fim do atendimento é recalculado a partir do mesmo início.
          </p>
          <Label text="Valor cobrado (opcional: deixe vazio para usar a soma)" className="mt-4 max-w-xs">
            <input name="preco" inputMode="decimal" placeholder="Ex.: 85,00" className={inputClass} />
          </Label>
          <SubmitButton className="mt-4">Salvar serviços</SubmitButton>
        </ActionForm>
      </Section>

      <Section icon={UserRound} title="Cliente">
        <ActionForm action={changeClient} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="id" value={a.id} />
          <Label text="Passar este atendimento para" className="min-w-64 flex-1">
            <select name="clienteId" defaultValue={a.cliente_id} className={inputClass}>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome} · {formatPhone(c.whatsapp)}
                </option>
              ))}
            </select>
          </Label>
          <SubmitButton variant="outline">Trocar cliente</SubmitButton>
        </ActionForm>
        <p className="mt-2 text-xs text-muted">Para uma cliente nova, crie o agendamento na agenda e cancele este.</p>
      </Section>

      <Section icon={NotebookPen} title="Observação do atendimento">
        <ActionForm action={saveNote}>
          <input type="hidden" name="id" value={a.id} />
          <textarea name="observacao" aria-label="Observação do atendimento" rows={3} maxLength={500} defaultValue={a.observacao} className={inputClass} />
          <SubmitButton className="mt-3">Salvar observação</SubmitButton>
        </ActionForm>
      </Section>
    </>
  );
}
