/**
 * Serviços de um atendimento. Um atendimento pode ter vários serviços; cada um fica gravado como uma
 * "linha" com nome, preço e duração DA ÉPOCA (mudar o catálogo depois não altera o histórico).
 * Funções puras: duração e valor totais saem sempre da soma das linhas.
 */
import type { PublicService } from "./types";

export interface ServiceLine {
  /** null quando o serviço do catálogo foi removido depois (o histórico continua). */
  servico_id: string | null;
  nome: string;
  preco_centavos: number;
  duracao_minutos: number;
}

/** Quantos serviços cabem num atendimento. */
export const MAX_SERVICOS = 6;

export const lineOf = (s: PublicService): ServiceLine => ({
  servico_id: s.id,
  nome: s.nome,
  preco_centavos: s.preco_centavos,
  duracao_minutos: s.duracao_minutos,
});

export function sumLines(lines: Pick<ServiceLine, "preco_centavos" | "duracao_minutos">[]) {
  return {
    preco_centavos: lines.reduce((s, l) => s + l.preco_centavos, 0),
    duracao_minutos: lines.reduce((s, l) => s + l.duracao_minutos, 0),
  };
}

/** "Manicure e pedicure + Design de sobrancelhas": o texto da agenda, do histórico e do WhatsApp. */
export const joinNames = (lines: Pick<ServiceLine, "nome">[]) => lines.map((l) => l.nome).join(" + ");

/**
 * Lê uma lista de ids vinda da URL ("a,b,c") ou de um formulário: só ids no formato de UUID (qualquer outra coisa
 * é descartada, em vez de estourar como erro 500 no banco), sem repetir e com limite.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseServiceIds(value: string | string[] | null | undefined, max = MAX_SERVICOS): string[] {
  const raw = Array.isArray(value) ? value : (value ?? "").split(",");
  return [...new Set(raw.map((v) => v.trim()).filter((v) => UUID_RE.test(v)))].slice(0, max);
}
