import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, MessageCircle, Repeat } from "lucide-react";
import { Card, PageTitle } from "@/components/admin/page-title";
import { CopiarMensagem } from "@/components/admin/copiar-mensagem";
import { MensagensAbas } from "@/components/admin/mensagens-abas";
import { btn, inputClass } from "@/components/ui/button";
import { getSettings, listAppointments, listFixedClientIds } from "@/lib/data";
import { formatPhone, whatsappLink } from "@/lib/format";
import { type MonthlyKind, filterGroups, groupMonthly, isMonth, monthBounds, monthTitle, monthlyScheduleMessage, monthlyStatementMessage, shiftMonth } from "@/lib/monthly";
import { capitalize, nowInTz, todayInTz } from "@/lib/time";

export const metadata: Metadata = { title: "Fechamento e cronograma mensal" };

export default async function MensalPage({ searchParams }: PageProps<"/admin/lembretes/mensal">) {
  const [{ tipo, mes, todas, cliente }, settings] = await Promise.all([searchParams, getSettings()]);
  const kind: MonthlyKind = tipo === "cronograma" ? "cronograma" : "fechamento";
  const now = nowInTz(settings.timezone);
  const thisMonth = todayInTz(settings.timezone).slice(0, 7);
  // Fechamento: o mês que está acabando. Cronograma: o mês que vem (é o que se manda antes de começar).
  const ym = typeof mes === "string" && isMonth(mes) ? mes : kind === "fechamento" ? thisMonth : shiftMonth(thisMonth, 1);
  const { from, to } = monthBounds(ym);

  // O fechamento é das clientes fixas (a profissional pode ver todas). O cronograma é de todas.
  const soFixas = kind === "fechamento" && todas !== "1";
  const [appointments, fixas] = await Promise.all([listAppointments(from, to), listFixedClientIds()]);
  const busca = typeof cliente === "string" ? cliente.trim().slice(0, 60) : "";
  const doMes = groupMonthly(appointments, kind, now, soFixas ? fixas : null);
  const groups = filterGroups(doMes, busca);

  const href = (m: string, extra = "") => `/admin/lembretes/mensal?tipo=${kind}&mes=${m}${extra}${busca ? `&cliente=${encodeURIComponent(busca)}` : ""}`;
  const extraTodas = kind === "fechamento" && todas === "1" ? "&todas=1" : "";

  return (
    <>
      <MensagensAbas ativa={kind} />
      <PageTitle
        title={kind === "fechamento" ? "Fechamento mensal" : "Cronograma mensal"}
        subtitle={
          kind === "fechamento"
            ? "Resumo dos atendimentos realizados no mês, uma mensagem por cliente. Sem valores."
            : "Os atendimentos marcados no mês (fixos e avulsos), uma mensagem por cliente."
        }
      >
        <div className="flex items-center gap-1">
          <Link href={href(shiftMonth(ym, -1), extraTodas)} className={btn("outline", "sm", "px-2.5")} aria-label="Mês anterior">
            <ChevronLeft className="size-4" />
          </Link>
          <span className="px-2 text-sm font-medium">{capitalize(monthTitle(ym))}</span>
          <Link href={href(shiftMonth(ym, 1), extraTodas)} className={btn("outline", "sm", "px-2.5")} aria-label="Próximo mês">
            <ChevronRight className="size-4" />
          </Link>
        </div>
      </PageTitle>

      <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
        <input type="hidden" name="tipo" value={kind} />
        <input type="hidden" name="mes" value={ym} />
        {kind === "fechamento" && todas === "1" && <input type="hidden" name="todas" value="1" />}
        <input
          type="search"
          name="cliente"
          defaultValue={busca}
          placeholder="Buscar cliente por nome ou telefone"
          aria-label="Buscar cliente por nome ou telefone"
          className={`${inputClass} min-w-0 flex-1 sm:max-w-sm`}
        />
        <button type="submit" className={btn("outline", "sm")}>
          Buscar
        </button>
        {busca && (
          <Link href={`/admin/lembretes/mensal?tipo=${kind}&mes=${ym}${extraTodas}`} className={btn("ghost", "sm")}>
            Limpar
          </Link>
        )}
      </form>

      {kind === "fechamento" && (
        <p className="mb-4 text-sm text-muted">
          {soFixas ? "Mostrando só as clientes fixas. " : "Mostrando todas as clientes com atendimento realizado. "}
          <Link href={soFixas ? href(ym, "&todas=1") : href(ym)} className="font-medium text-primary hover:underline">
            {soFixas ? "Mostrar todas" : "Mostrar só as fixas"}
          </Link>
        </p>
      )}

      {groups.length === 0 ? (
        <Card className="text-center text-muted">
          {busca && doMes.length > 0
            ? `Nenhuma cliente encontrada para "${busca}" neste mês.`
            : kind === "fechamento"
              ? "Nenhum atendimento realizado neste mês para resumir."
              : "Nenhum atendimento marcado neste mês."}
        </Card>
      ) : (
        <ul className="space-y-3">
          {groups.map((g) => {
            const texto = (kind === "fechamento" ? monthlyStatementMessage : monthlyScheduleMessage)({ nome: g.nome, mes: ym, itens: g.itens });
            return (
              <li key={g.clienteId} className="rounded-2xl border border-line bg-surface p-4">
                <div>
                  <Link href={`/admin/clientes/${g.clienteId}`} className="-my-2 inline-block py-2 font-semibold hover:underline">
                    {g.nome}
                  </Link>
                  <span className="text-sm text-muted"> · {formatPhone(g.whatsapp)}</span>
                  {fixas.has(g.clienteId) && (
                    <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">
                      <Repeat className="size-3" /> Fixa
                    </span>
                  )}
                  <p className="mt-1 text-sm text-muted">
                    {g.itens.length} {g.itens.length === 1 ? "atendimento" : "atendimentos"}
                  </p>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <a href={whatsappLink(g.whatsapp, texto)} target="_blank" rel="noopener noreferrer" className={btn("whatsapp", "sm")}>
                    <MessageCircle className="size-4" /> Abrir no WhatsApp
                  </a>
                  <CopiarMensagem texto={texto} />
                </div>
                <details className="mt-2 text-sm" open>
                  <summary className="-my-2 cursor-pointer py-2 text-muted">Mensagem</summary>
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
