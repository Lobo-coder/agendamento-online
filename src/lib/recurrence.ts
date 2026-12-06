/**
 * Regras PURAS das clientes fixas (sem banco, sem relógio): quais datas uma recorrência gera e como
 * descrevê-la em português. Testadas em recurrence.test.ts.
 */
import { WEEKDAYS, addDays, addMonths, addMonthsClamped, endOfMonth, weekdayOf } from "./time";

export type Frequency = "semanal" | "quinzenal" | "3_semanas" | "4_semanas" | "mensal";

export const FREQUENCIES: { value: Frequency; label: string; weeks: number | null }[] = [
  { value: "semanal", label: "Toda semana", weeks: 1 },
  { value: "quinzenal", label: "A cada 2 semanas", weeks: 2 },
  { value: "3_semanas", label: "A cada 3 semanas", weeks: 3 },
  { value: "4_semanas", label: "A cada 4 semanas", weeks: 4 },
  { value: "mensal", label: "Todo mês (mesma semana do mês)", weeks: null },
];

export type Horizon = "mes" | "30d" | "2m" | "3m" | "6m" | "12m";

export const HORIZONS: { value: Horizon; label: string }[] = [
  { value: "mes", label: "Até o fim do mês" },
  { value: "30d", label: "Próximos 30 dias" },
  { value: "2m", label: "Próximos 2 meses" },
  { value: "3m", label: "Próximos 3 meses" },
  { value: "6m", label: "Próximos 6 meses" },
  { value: "12m", label: "Próximos 12 meses (1 ano)" },
];

/** Trava de segurança: nenhuma recorrência gera mais do que isso de uma vez. */
export const MAX_OCCURRENCES = 60;

/** Último dia (inclusive) em que a recorrência gera horários. */
export function untilFromHorizon(start: string, horizon: Horizon): string {
  switch (horizon) {
    case "mes":
      return endOfMonth(start);
    case "30d":
      return addDays(start, 30);
    case "2m":
      return addMonthsClamped(start, 2);
    case "3m":
      return addMonthsClamped(start, 3);
    case "6m":
      return addMonthsClamped(start, 6);
    case "12m":
      return addMonthsClamped(start, 12);
  }
}

/** Durações oferecidas em "Editar recorrência" (em meses, contados a partir do início original). */
export const EXTEND_MONTHS = [3, 6, 9, 12] as const;

/** Limite da duração total de uma recorrência: 24 meses a partir do início. */
export const MAX_MONTHS = 24;

/** Último dia da recorrência com `months` meses de duração a partir do início original. */
export const untilFromMonths = (start: string, months: number) => addMonthsClamped(start, months);

/**
 * Datas NOVAS para estender uma recorrência já existente: continua do último horário da série (`anchor`)
 * e só devolve o que passa de `ateAtual`, até `ateNovo`. Nunca repete datas que a série já cobre.
 */
export function extensionDates(anchor: string, frequency: Frequency, ateAtual: string, ateNovo: string): string[] {
  return generateDates(anchor, frequency, ateNovo, 200).filter((d) => d > ateAtual && d <= ateNovo);
}

/** 1ª, 2ª, 3ª, 4ª ou 5ª ocorrência daquele dia da semana no mês (ex.: 2ª terça). */
export const nthWeekdayOfMonth = (date: string) => Math.floor((Number(date.slice(8)) - 1) / 7) + 1;

/** Mesma "N-ésima semana" no mês de `monthFirst`; se não existir (ex.: 5ª sexta), a última. */
function sameNthWeekday(monthFirst: string, weekday: number, nth: number) {
  const firstHit = addDays(monthFirst, (weekday - weekdayOf(monthFirst) + 7) % 7);
  const candidate = addDays(firstHit, (nth - 1) * 7);
  return candidate.slice(0, 7) === monthFirst.slice(0, 7) ? candidate : addDays(candidate, -7);
}

/**
 * Datas geradas, da primeira (`start`) até `until` (inclusive).
 *  - semanal / a cada N semanas: de 7·N em 7·N dias;
 *  - mensal: mesmo dia da semana na mesma semana do mês (ex.: toda 2ª terça).
 */
export function generateDates(start: string, frequency: Frequency, until: string, max = MAX_OCCURRENCES): string[] {
  const out: string[] = [];
  const weeks = FREQUENCIES.find((f) => f.value === frequency)?.weeks;
  if (weeks) {
    for (let d = start; d <= until && out.length < max; d = addDays(d, weeks * 7)) out.push(d);
    return out;
  }
  const weekday = weekdayOf(start);
  const nth = nthWeekdayOfMonth(start);
  for (let k = 0; out.length < max; k++) {
    const d = k === 0 ? start : sameNthWeekday(addMonths(start, k), weekday, nth);
    if (d > until) break;
    out.push(d);
  }
  return out;
}

const ORDINAL = ["", "1ª", "2ª", "3ª", "4ª", "5ª"];

/** "Toda terça às 14:00", "Todo sábado às 09:00", "A cada 2 semanas, terça às 14:00", "Todo mês (2ª terça) às 14:00". */
export function describeRecurrence(r: { frequencia: Frequency; dia_semana: number; horario: string; inicio: string }) {
  const day = WEEKDAYS[r.dia_semana].toLowerCase();
  // sábado e domingo são masculinos: "Todo sábado", "2º domingo".
  const masculino = r.dia_semana === 0 || r.dia_semana === 6;
  const weeks = FREQUENCIES.find((f) => f.value === r.frequencia)?.weeks;
  if (weeks === 1) return `${masculino ? "Todo" : "Toda"} ${day} às ${r.horario}`;
  if (weeks) return `A cada ${weeks} semanas, ${day} às ${r.horario}`;
  const nth = ORDINAL[nthWeekdayOfMonth(r.inicio)];
  return `Todo mês (${masculino ? nth.replace("ª", "º") : nth} ${day}) às ${r.horario}`;
}
