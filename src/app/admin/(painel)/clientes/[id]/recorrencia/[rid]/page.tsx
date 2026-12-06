import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarRange, Eye, Repeat } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { Card, Label, PageTitle } from "@/components/admin/page-title";
import { btn, inputClass } from "@/components/ui/button";
import { planRecurrenceUntil } from "@/lib/booking";
import { getRecurrenceRule, getSettings, listSeriesUpcoming } from "@/lib/data";
import { formatMoney } from "@/lib/format";
import { EXTEND_MONTHS, MAX_MONTHS, describeRecurrence, untilFromMonths } from "@/lib/recurrence";
import { capitalize, formatDateLong, formatDateShort, isValidDate, nowInTz, timePart } from "@/lib/time";
import { changeRecurrenceDuration } from "../../../../actions";

export const metadata: Metadata = { title: "Editar recorrência" };

const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Duração em meses inteiros entre o início e o fim ("6 meses", "1 ano"). */
function duracao(inicio: string, ate: string) {
  const meses = (Number(ate.slice(0, 4)) - Number(inicio.slice(0, 4))) * 12 + Number(ate.slice(5, 7)) - Number(inicio.slice(5, 7)) + (Number(ate.slice(8)) >= Number(inicio.slice(8)) ? 0 : -1);
  if (meses <= 0) return "menos de 1 mês";
  if (meses === 12) return "1 ano";
  return `${meses} ${meses === 1 ? "mês" : "meses"}`;
}

const MOTIVO_ERRO = {
  nao_encontrada: "Cliente fixa não encontrada.",
  encerrada: "Esta cliente fixa já foi encerrada.",
  data_invalida: "Escolha uma data válida.",
  sem_mudanca: "A recorrência já termina nesta data. Escolha outra duração para ver a prévia.",
  muito_longe: `A recorrência pode durar no máximo ${MAX_MONTHS} meses a partir do início.`,
  no_passado: "O novo fim não pode ser antes de hoje nem do início da recorrência.",
} as const;

export default async function EditarRecorrenciaPage({ params, searchParams }: PageProps<"/admin/clientes/[id]/recorrencia/[rid]">) {
  const [{ id, rid }, { meses, data }, settings] = await Promise.all([params, searchParams, getSettings()]);
  if (!/^[0-9a-f-]{36}$/i.test(rid)) notFound();
  const regra = await getRecurrenceRule(rid);
  if (!regra || regra.cliente_id !== id) notFound();
  const now = nowInTz(settings.timezone);

  // A escolha vem pela URL (formulário GET): a prévia é só uma página, não grava nada.
  const m = typeof meses === "string" ? Number(meses) : NaN;
  const ateEscolhido =
    typeof data === "string" && isValidDate(data) ? data : (EXTEND_MONTHS as readonly number[]).includes(m) ? untilFromMonths(regra.inicio, m) : null;
  const previa = regra.ativa && ateEscolhido ? await planRecurrenceUntil(rid, ateEscolhido) : null;
  const proximos = await listSeriesUpcoming(rid, now);

  return (
    <>
      <Link href={`/admin/clientes/${id}`} className="mb-2 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Voltar para a ficha da cliente
      </Link>
      <PageTitle title="Editar recorrência" subtitle={`${regra.nome} · ${regra.servico_nome} · ${formatMoney(regra.preco_centavos)}`} />

      <Card className="mb-6 text-sm">
        <h2 className="mb-3 flex items-center gap-2 text-xl font-semibold">
          <Repeat className="size-5 text-primary" /> Como está hoje
        </h2>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <div>
            <dt className="text-muted">Frequência, dia e horário</dt>
            <dd className="font-medium">{describeRecurrence(regra)}</dd>
          </div>
          <div>
            <dt className="text-muted">Duração atual</dt>
            <dd className="font-medium">{duracao(regra.inicio, regra.ate)}</dd>
          </div>
          <div>
            <dt className="text-muted">Data de início</dt>
            <dd className="font-medium">{dm(regra.inicio)}</dd>
          </div>
          <div>
            <dt className="text-muted">Data de término</dt>
            <dd className="font-medium">{dm(regra.ate)}</dd>
          </div>
        </dl>
        {!regra.ativa && <p className="mt-3 text-danger">Esta cliente fixa foi encerrada. Não dá para mudar a duração.</p>}
      </Card>

      {regra.ativa && (
        <Card className="mb-6">
          <h2 className="mb-1 flex items-center gap-2 text-xl font-semibold">
            <CalendarRange className="size-5 text-primary" /> Alterar duração
          </h2>
          <p className="mb-4 text-sm text-muted">
            A duração conta a partir do início ({dm(regra.inicio)}). Dia, horário e serviço continuam os mesmos, e os horários que já existem não mudam.
          </p>
          <form method="get" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Label text="Duração total">
              <select name="meses" defaultValue={typeof meses === "string" ? meses : ""} className={inputClass}>
                <option value="">Escolha</option>
                {EXTEND_MONTHS.map((n) => (
                  <option key={n} value={n}>
                    {n === 12 ? "12 meses (1 ano)" : `${n} meses`}
                  </option>
                ))}
              </select>
            </Label>
            <Label text="Ou uma data final">
              <input type="date" name="data" defaultValue={typeof data === "string" ? data : ""} className={inputClass} />
            </Label>
            <button type="submit" className={btn("outline")}>
              <Eye className="size-4" /> Pré-visualizar
            </button>
          </form>
          <p className="mt-2 text-xs text-muted">Se preencher a data final, ela vale no lugar da duração.</p>
        </Card>
      )}

      {previa?.status === "error" && <Card className="mb-6 text-sm text-danger">{MOTIVO_ERRO[previa.error]}</Card>}

      {previa?.status === "ok" && (
        <Card className="mb-6 text-sm">
          <h2 className="mb-3 text-xl font-semibold">Prévia da mudança</h2>
          <p>
            Termina em <strong>{dm(previa.plan.ateAtual)}</strong> e passará a terminar em <strong>{dm(previa.plan.ateNovo)}</strong> (
            {duracao(previa.plan.inicio, previa.plan.ateNovo)} no total).
          </p>

          {previa.plan.adicionar.length > 0 && (
            <div className="mt-3">
              <p className="font-medium">
                {previa.plan.adicionar.length} {previa.plan.adicionar.length === 1 ? "horário novo será marcado" : "horários novos serão marcados"}:
              </p>
              <p className="mt-1 text-muted">{previa.plan.adicionar.map((d) => formatDateShort(d)).join(", ")}</p>
            </div>
          )}
          {previa.plan.conflitos.length > 0 && (
            <div className="mt-3 rounded-xl bg-warn-soft p-3 text-warn">
              <p className="font-medium">
                {previa.plan.conflitos.length} {previa.plan.conflitos.length === 1 ? "data não cabe" : "datas não cabem"} na agenda:
              </p>
              <ul className="mt-1">
                {previa.plan.conflitos.map((c) => (
                  <li key={c.data}>
                    {dm(c.data)} – {c.motivo}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {previa.plan.cancelar.length > 0 && (
            <div className="mt-3 rounded-xl bg-danger-soft p-3 text-danger">
              <p className="font-medium">
                {previa.plan.cancelar.length} {previa.plan.cancelar.length === 1 ? "horário futuro será cancelado" : "horários futuros serão cancelados"}:
              </p>
              <p className="mt-1">{previa.plan.cancelar.map((c) => formatDateShort(c.data)).join(", ")}</p>
            </div>
          )}
          {previa.plan.adicionar.length === 0 && previa.plan.conflitos.length === 0 && previa.plan.cancelar.length === 0 && (
            <p className="mt-3 text-muted">Nenhum horário será criado nem cancelado. Só a data de término muda.</p>
          )}

          <ActionForm
            action={changeRecurrenceDuration}
            confirm={
              previa.plan.cancelar.length > 0
                ? `Diminuir a duração? ${previa.plan.cancelar.length} horários futuros serão CANCELADOS. Os já realizados continuam no histórico.`
                : `Mudar o fim da recorrência para ${dm(previa.plan.ateNovo)}?`
            }
            className="mt-4 border-t border-line pt-4"
          >
            <input type="hidden" name="id" value={rid} />
            <input type="hidden" name="ate" value={previa.plan.ateNovo} />
            {previa.plan.conflitos.length > 0 && (
              <label className="mb-3 flex items-center gap-2 text-sm">
                <input type="checkbox" name="pular" className="size-4 accent-primary" /> Pular as datas que não cabem (e criar as outras)
              </label>
            )}
            <SubmitButton variant={previa.plan.cancelar.length > 0 ? "danger" : "primary"}>Confirmar mudança</SubmitButton>
          </ActionForm>
        </Card>
      )}

      <Card className="text-sm">
        <h2 className="mb-3 text-xl font-semibold">Horários futuros ({proximos.length})</h2>
        {proximos.length === 0 ? (
          <p className="text-muted">Nenhum horário futuro marcado.</p>
        ) : (
          <ul className="grid gap-1 text-muted sm:grid-cols-2">
            {proximos.map((a) => (
              <li key={a.id}>
                <Link href={`/admin/agendamentos/${a.id}`} className="hover:underline">
                  {capitalize(formatDateLong(a.starts_at.slice(0, 10)))}, {timePart(a.starts_at)}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
