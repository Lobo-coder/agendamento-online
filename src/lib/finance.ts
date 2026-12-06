/**
 * Regras financeiras da cliente: funções PURAS (sem banco, sem relógio), testadas em finance.test.ts.
 *
 *  - O status financeiro NÃO é gravado: sai de (status, cobrança, pagamento, fechamento).
 *  - Só conta o que já foi REALIZADO e não foi cancelado (concluído, ou agendado cujo horário já passou).
 *    Cancelado e falta nunca entram nos totais.
 *  - Avulso é pago no próprio atendimento; pacote, no fechamento. Nunca os dois.
 */
import { addDays, addMonthsClamped, endOfMonth, startOfMonth } from "./time";
import type { Appointment } from "./types";

export type FinStatus = "pago" | "pendente" | "em_fechamento" | "fechado" | "cancelado";

export const FIN_LABEL: Record<FinStatus, string> = {
  pago: "Pago",
  pendente: "Pendente",
  em_fechamento: "Em fechamento",
  fechado: "Fechado · a receber",
  cancelado: "Cancelado",
};

export const BILLING_LABEL = { avulso: "Paga a cada atendimento", pacote: "Pacote (paga no fechamento)" } as const;

/** O que as regras precisam de um atendimento. */
export type FinanceItem = Pick<
  Appointment,
  "id" | "status" | "cobranca" | "pago_em" | "fechamento_id" | "fechamento_pago_em" | "preco_centavos" | "starts_at" | "ends_at" | "servico_nome"
>;

const ativo = (s: Appointment["status"]) => s === "agendado" || s === "concluido";

/** Já aconteceu (e não foi cancelado nem falta): entra em gasto, pago, pendente e fechamento. `now` = "YYYY-MM-DDTHH:MI". */
export function isRealized(a: Pick<FinanceItem, "status" | "ends_at">, now: string) {
  return a.status === "concluido" || (a.status === "agendado" && a.ends_at <= now);
}

export function financialStatus(a: Pick<FinanceItem, "status" | "cobranca" | "pago_em" | "fechamento_id" | "fechamento_pago_em">): FinStatus {
  if (!ativo(a.status)) return "cancelado";
  if (a.cobranca === "avulso") return a.pago_em ? "pago" : "pendente";
  if (!a.fechamento_id) return "em_fechamento";
  return a.fechamento_pago_em ? "pago" : "fechado";
}

export interface FinanceSummary {
  atendimentos: number;
  /** Tudo o que foi realizado (pago + a receber). */
  total_centavos: number;
  pago_centavos: number;
  pendente_centavos: number;
}

export function summarize(items: FinanceItem[], now: string): FinanceSummary {
  const done = items.filter((a) => isRealized(a, now));
  const total = done.reduce((s, a) => s + a.preco_centavos, 0);
  const pago = done.filter((a) => financialStatus(a) === "pago").reduce((s, a) => s + a.preco_centavos, 0);
  return { atendimentos: done.length, total_centavos: total, pago_centavos: pago, pendente_centavos: total - pago };
}

export interface Fechamento {
  id: string;
  titulo: string;
  pago_em: string | null;
  criado_em: string;
}

export interface PackageView<T extends FinanceItem> {
  /** Realizados em pacote e fora de qualquer fechamento: é o que "Fazer fechamento" fecha. */
  atual: T[];
  atual_total_centavos: number;
  /** Em pacote, ainda não aconteceram: só entram no fechamento depois de realizados. */
  previstos: T[];
  /** Mais recentes primeiro. */
  fechados: { fechamento: Fechamento; itens: T[]; total_centavos: number; pago: boolean }[];
  a_receber_centavos: number;
}

export function buildPackages<T extends FinanceItem>(items: T[], fechamentos: Fechamento[], now: string): PackageView<T> {
  const byDate = (a: T, b: T) => a.starts_at.localeCompare(b.starts_at);
  const pacote = items.filter((a) => a.cobranca === "pacote" && ativo(a.status));
  const abertos = pacote.filter((a) => !a.fechamento_id);
  const atual = abertos.filter((a) => isRealized(a, now)).sort(byDate);
  const fechados = [...fechamentos]
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
    .map((f) => {
      const itens = pacote.filter((a) => a.fechamento_id === f.id).sort(byDate);
      return { fechamento: f, itens, total_centavos: itens.reduce((s, a) => s + a.preco_centavos, 0), pago: Boolean(f.pago_em) };
    });
  return {
    atual,
    atual_total_centavos: atual.reduce((s, a) => s + a.preco_centavos, 0),
    previstos: abertos.filter((a) => !isRealized(a, now)).sort(byDate),
    fechados,
    a_receber_centavos: fechados.filter((f) => !f.pago).reduce((s, f) => s + f.total_centavos, 0),
  };
}

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const mes = (date: string) => MESES[Number(date.slice(5, 7)) - 1];

/** "Fechamento - Outubro/2026" (ou "Fechamento - Setembro a Outubro/2026" quando atravessa meses). */
export function packageTitle(items: Pick<FinanceItem, "starts_at">[]): string {
  const dates = items.map((a) => a.starts_at.slice(0, 10)).sort();
  if (dates.length === 0) return "Fechamento";
  const [first, last] = [dates[0], dates[dates.length - 1]];
  if (first.slice(0, 7) === last.slice(0, 7)) return `Fechamento - ${mes(first)}/${first.slice(0, 4)}`;
  if (first.slice(0, 4) === last.slice(0, 4)) return `Fechamento - ${mes(first)} a ${mes(last)}/${last.slice(0, 4)}`;
  return `Fechamento - ${mes(first)}/${first.slice(0, 4)} a ${mes(last)}/${last.slice(0, 4)}`;
}

/* ---------- filtros do histórico ---------- */

export type PeriodPreset = "mes" | "mes_anterior" | "3m" | "6m" | "ano" | "tudo";

export const PERIOD_OPTIONS: { value: PeriodPreset; label: string }[] = [
  { value: "tudo", label: "Todo o período" },
  { value: "mes", label: "Este mês" },
  { value: "mes_anterior", label: "Mês anterior" },
  { value: "3m", label: "Últimos 3 meses" },
  { value: "6m", label: "Últimos 6 meses" },
  { value: "ano", label: "Este ano" },
];

/** Datas inclusive nas duas pontas; null = sem limite daquele lado. */
export function periodRange(preset: PeriodPreset, today: string): { from: string | null; to: string | null } {
  switch (preset) {
    case "mes":
      return { from: startOfMonth(today), to: endOfMonth(today) };
    case "mes_anterior": {
      const ultimo = addDays(startOfMonth(today), -1);
      return { from: startOfMonth(ultimo), to: ultimo };
    }
    case "3m":
      return { from: addDays(addMonthsClamped(today, -3), 1), to: today };
    case "6m":
      return { from: addDays(addMonthsClamped(today, -6), 1), to: today };
    case "ano":
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    default:
      return { from: null, to: null };
  }
}

export const inRange = (startsAt: string, r: { from: string | null; to: string | null }) => {
  const d = startsAt.slice(0, 10);
  return (!r.from || d >= r.from) && (!r.to || d <= r.to);
};

export type HistoryFilter = "todos" | "pagos" | "pendentes" | "pacotes" | "avulsos";

export const HISTORY_OPTIONS: { value: HistoryFilter; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "pagos", label: "Pagos" },
  { value: "pendentes", label: "A receber" },
  { value: "pacotes", label: "Pacote" },
  { value: "avulsos", label: "Pagos a cada atendimento" },
];

export function matchesHistory(a: FinanceItem, filter: HistoryFilter) {
  if (filter === "todos") return true;
  const st = financialStatus(a);
  if (st === "cancelado") return false; // cancelado só aparece em "Todos"
  switch (filter) {
    case "pagos":
      return st === "pago";
    case "pendentes":
      return st !== "pago";
    case "pacotes":
      return a.cobranca === "pacote";
    case "avulsos":
      return a.cobranca === "avulso";
  }
}
