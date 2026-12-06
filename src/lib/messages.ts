/**
 * Mensagens de WhatsApp a partir dos modelos que a profissional escreve em Ajustes.
 * Funções puras (servidor e navegador). Nada é enviado sozinho: o painel abre o WhatsApp com o texto pronto.
 */
import { formatMoney } from "./format";
import { capitalize, formatDateLong, timePart } from "./time";

export interface MessageData {
  nome: string;
  servico: string;
  data: string; // YYYY-MM-DD
  horario: string; // HH:mm
  precoCentavos?: number;
  /** Lista pronta dos horários (um por linha), para [AGENDAMENTOS]. */
  agendamentos?: string;
  /** Endereço, para [LOCAL]. */
  local?: string;
}

export const MESSAGE_PLACEHOLDERS = ["[NOME]", "[SERVIÇO]", "[DATA]", "[HORÁRIO]", "[VALOR]"];
export const WEEKLY_PLACEHOLDERS = ["[NOME]", "[AGENDAMENTOS]", "[LOCAL]"];

/** Primeiro nome, bem escrito: "MARIA CLARA" e "maria clara" viram "Maria"; "Ana" fica "Ana". */
export function firstName(nome: string) {
  const n = nome.trim().split(/\s+/)[0] ?? "";
  return n === n.toLowerCase() || n === n.toUpperCase() ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : n;
}

/**
 * Troca [NOME] [SERVIÇO] [DATA] [HORÁRIO] [VALOR] [AGENDAMENTOS] [LOCAL], com ou sem acento e em qualquer
 * caixa ("[servico]" também vale). Marcador desconhecido fica como está, para ela perceber o erro.
 */
export function fillMessage(template: string, m: MessageData) {
  const values: Record<string, string> = {
    NOME: firstName(m.nome),
    SERVICO: m.servico,
    DATA: m.data ? formatDateLong(m.data) : "",
    HORARIO: m.horario,
    VALOR: m.precoCentavos != null ? formatMoney(m.precoCentavos) : "",
    AGENDAMENTOS: m.agendamentos ?? "",
    LOCAL: m.local ?? "",
  };
  return template.replace(/\[([^\]]+)\]/g, (match, key: string) => {
    const k = key.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().trim();
    return k in values ? values[k] : match;
  });
}

export interface WeeklyItem {
  starts_at: string; // "YYYY-MM-DDTHH:MI"
  servico_nome: string;
}

/**
 * Lembrete semanal de UMA cliente: a lista dos horários dela (um por linha) dentro do texto da profissional.
 * Sem endereço cadastrado, a linha do [LOCAL] some em vez de ficar vazia.
 */
export function weeklyMessage(o: { template: string; nome: string; itens: WeeklyItem[]; local?: string }) {
  const lista = o.itens.map((i) => `• ${capitalize(formatDateLong(i.starts_at.slice(0, 10)))}, às ${timePart(i.starts_at)} – ${i.servico_nome}`).join("\n");
  const local = (o.local ?? "").trim();
  const template = local
    ? o.template
    : o.template
        .split("\n")
        .filter((l) => !/\[LOCAL\]/i.test(l))
        .join("\n");
  return fillMessage(template, { nome: o.nome, servico: "", data: "", horario: "", agendamentos: lista, local })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Fechamento (ou resumo do que já acumulou) para mandar à cliente pelo WhatsApp: cada atendimento com
 * data, serviços e valor, e o total. A profissional ainda pode editar no WhatsApp antes de enviar
 * (por exemplo, para incluir a chave Pix).
 *  - `previa`: fechamento ainda não feito (resumo até agora).
 *  - `pago`: o fechamento já foi pago (vira um recibo).
 */
export function statementMessage(o: {
  nome: string;
  titulo: string;
  itens: (WeeklyItem & { preco_centavos: number })[];
  totalCentavos: number;
  negocio?: string;
  previa?: boolean;
  pago?: boolean;
}) {
  const periodo = o.titulo.replace(/^Fechamento\s*-\s*/i, "").trim();
  const quando = periodo && periodo !== "Fechamento" ? ` (${periodo})` : "";
  const abertura = o.previa
    ? `Olá, ${firstName(o.nome)}! Segue o resumo dos seus atendimentos${quando}, até agora:`
    : `Olá, ${firstName(o.nome)}! Segue o seu fechamento${quando}:`;
  const linhas = o.itens.map(
    (i) => `• ${i.starts_at.slice(8, 10)}/${i.starts_at.slice(5, 7)} – ${i.servico_nome}: ${formatMoney(i.preco_centavos)}`,
  );
  const fecho = o.pago ? "Pagamento recebido. Muito obrigada!" : "Para combinar o pagamento, é só me responder por aqui.";
  return [abertura, "", ...linhas, "", `Total: ${formatMoney(o.totalCentavos)}`, "", fecho, ...(o.negocio ? [`— ${o.negocio}`] : [])].join("\n");
}
