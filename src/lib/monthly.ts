/**
 * Mensagens do mês para as clientes: "Fechamento mensal" (o que foi realizado) e "Cronograma mensal" (o que está
 * marcado). Funções puras, sem banco e sem relógio: tudo entra por parâmetro. Nada é enviado sozinho; o painel
 * abre o WhatsApp com o texto pronto.
 */
import { isRealized } from "./finance";
import { firstName } from "./messages";
import { WEEKDAYS, addMonths, weekdayOf } from "./time";
import type { Appointment } from "./types";

export type MonthlyKind = "fechamento" | "cronograma";

const MONTH_NAMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export const isMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const monthName = (ym: string) => MONTH_NAMES[Number(ym.slice(5, 7)) - 1];
export const monthTitle = (ym: string) => `${monthName(ym)} de ${ym.slice(0, 4)}`;
export const shiftMonth = (ym: string, n: number) => addMonths(`${ym}-01`, n).slice(0, 7);

/** Início (inclusive) e fim (exclusive) do mês, no formato "YYYY-MM-DDTHH:MI" dos agendamentos. */
export const monthBounds = (ym: string) => ({ from: `${ym}-01T00:00`, to: `${shiftMonth(ym, 1)}-01T00:00` });

export interface MonthlyGroup {
  clienteId: string;
  nome: string;
  whatsapp: string;
  /** Atendimentos da cliente no mês, em ordem de data e horário. */
  itens: Appointment[];
}

/**
 * Junta os atendimentos do mês por cliente (pelo ID, nunca pelo nome).
 *  - fechamento: só o que foi REALIZADO (concluído, ou agendado cujo horário já passou). Cancelado e falta ficam de fora.
 *  - cronograma: o que está marcado no mês (agendado ou já concluído). Cancelado e falta ficam de fora.
 * `now` = "YYYY-MM-DDTHH:MI" no fuso do negócio. `onlyClients`: se vier, só essas clientes.
 */
export function groupMonthly(appointments: Appointment[], kind: MonthlyKind, now: string, onlyClients?: Set<string> | null): MonthlyGroup[] {
  const byClient = new Map<string, Appointment[]>();
  for (const a of appointments) {
    if (onlyClients && !onlyClients.has(a.cliente_id)) continue;
    const entra = kind === "fechamento" ? isRealized(a, now) : a.status === "agendado" || a.status === "concluido";
    if (!entra) continue;
    byClient.set(a.cliente_id, [...(byClient.get(a.cliente_id) ?? []), a]);
  }
  return [...byClient.values()]
    .map((list) => {
      const itens = [...list].sort((x, y) => x.starts_at.localeCompare(y.starts_at));
      return { clienteId: itens[0].cliente_id, nome: itens[0].cliente_nome, whatsapp: itens[0].cliente_whatsapp, itens };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

const dm = (startsAt: string) => `${startsAt.slice(8, 10)}/${startsAt.slice(5, 7)}`;
const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);

/** Resumo dos atendimentos REALIZADOS no mês, sem valores. */
export function monthlyStatementMessage(o: { nome: string; mes: string; itens: Pick<Appointment, "starts_at" | "servico_nome">[] }) {
  const linhas = o.itens.map((i) => `• ${dm(i.starts_at)} – ${i.servico_nome}`);
  return [
    `Olá, ${firstName(o.nome)}! Segue o resumo dos seus atendimentos de ${monthName(o.mes)}:`,
    "",
    ...linhas,
    "",
    `Total de atendimentos realizados: ${o.itens.length}`,
    "",
    "Obrigada pela confiança!",
  ].join("\n");
}

/** Lista dos atendimentos MARCADOS no mês (fixos e avulsos), em ordem. */
export function monthlyScheduleMessage(o: { nome: string; mes: string; itens: Pick<Appointment, "starts_at" | "servico_nome">[] }) {
  const linhas = o.itens.map((i) => `• ${dm(i.starts_at)} (${WEEKDAYS[weekdayOf(i.starts_at.slice(0, 10))].toLowerCase()}), às ${i.starts_at.slice(11, 16)} – ${i.servico_nome}`);
  return [
    `Olá, ${firstName(o.nome)}! Confira seus atendimentos agendados para ${monthName(o.mes)}:`,
    "",
    ...linhas,
    "",
    `${plural(o.itens.length, "1 atendimento marcado", `${o.itens.length} atendimentos marcados`)}. Esperamos você!`,
  ].join("\n");
}

const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Filtra as clientes pelo que a profissional digitou: parte do nome (sem acento e sem diferença de maiúscula) ou do telefone. */
export function filterGroups<T extends { nome: string; whatsapp: string }>(groups: T[], busca: string): T[] {
  const q = plain(busca);
  if (!q) return groups;
  const digitos = busca.replace(/\D/g, "");
  return groups.filter((g) => plain(g.nome).includes(q) || (digitos.length >= 3 && g.whatsapp.replace(/\D/g, "").includes(digitos)));
}
