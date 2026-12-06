/**
 * Regra de negócio central: quais horários estão livres num dia.
 * Função PURA (sem banco, sem relógio): tudo entra por parâmetro, então é fácil de testar.
 *
 * - Cada agendamento ativo ocupa [starts_at, blocked_until), onde blocked_until é o fim do
 *   atendimento + intervalo entre clientes (padrão 0).
 * - Um atendimento novo que começa em `t` precisa de [t, t + duração + intervalo) livre.
 * - A pausa do dia e os bloqueios valem só para o atendimento em si (sem o intervalo).
 */
import type { BusinessHour, DayException } from "./types";
import { absToDt, dtToAbs, intervalsOverlap, timePart, toMin, weekdayOf } from "./time";

export interface BusyPeriod {
  starts_at: string;
  blocked_until: string;
}

export interface BlockedPeriod {
  inicio: string;
  fim: string;
}

export interface SlotInput {
  date: string;
  hours?: BusinessHour;
  /** Somente agendamentos ATIVOS. */
  appointments: BusyPeriod[];
  blocks: BlockedPeriod[];
  /** "Agora" no fuso do negócio. Omitido = sem restrição de passado. */
  now?: string;
  minNoticeMin?: number;
  durationMin: number;
  bufferMin: number;
  stepMin: number;
}

type Range = [number, number];

const overlaps = (a: Range, b: Range) => intervalsOverlap(a[0], a[1], b[0], b[1]);

/**
 * Horário de funcionamento DA DATA: o dia especial, se houver (sem pausa, e atende mesmo que seja
 * folga na semana), senão o padrão daquele dia da semana. Todo cálculo de horário passa por aqui.
 */
export function effectiveHours(date: string, weekly: BusinessHour[], exceptions: DayException[] = []): BusinessHour | undefined {
  const dia_semana = weekdayOf(date);
  const special = exceptions.find((e) => e.data === date);
  if (special) return { dia_semana, atende: true, abre: special.abre, fecha: special.fecha, pausa_inicio: null, pausa_fim: null };
  return weekly.find((h) => h.dia_semana === dia_semana);
}

export function computeSlots(input: SlotInput): string[] {
  const { date, hours, durationMin, bufferMin, stepMin } = input;
  if (!hours || !hours.atende || durationMin <= 0 || stepMin <= 0) return [];

  const day0 = dtToAbs(`${date}T00:00`);
  const open = day0 + toMin(hours.abre);
  const close = day0 + toMin(hours.fecha);
  if (close <= open) return [];
  const pause: Range | null =
    hours.pausa_inicio && hours.pausa_fim ? [day0 + toMin(hours.pausa_inicio), day0 + toMin(hours.pausa_fim)] : null;

  const busy: Range[] = input.appointments.map((a) => [dtToAbs(a.starts_at), dtToAbs(a.blocked_until)]);
  const blocks: Range[] = input.blocks.map((b) => [dtToAbs(b.inicio), dtToAbs(b.fim)]);
  const earliest = input.now ? dtToAbs(input.now) + (input.minNoticeMin ?? 0) : -Infinity;
  const latestStart = close - durationMin;

  // Candidatos: a grade regular + "encaixes" logo depois de cada obstáculo, para não
  // desperdiçar tempo (ex.: atendimento até 15:10 → oferece 15:10, não só 15:30).
  const candidates = new Set<number>();
  for (let t = open; t <= latestStart; t += stepMin) candidates.add(t);
  const anchors = [...busy.map((b) => b[1]), ...blocks.map((b) => b[1])];
  if (pause) anchors.push(pause[1]);
  for (const t of anchors) if (t >= open && t <= latestStart) candidates.add(t);

  return [...candidates]
    .sort((a, b) => a - b)
    .filter((t) => {
      if (t < earliest) return false;
      const service: Range = [t, t + durationMin];
      if (pause && overlaps(service, pause)) return false;
      if (blocks.some((b) => overlaps(service, b))) return false;
      const withBuffer: Range = [t, t + durationMin + bufferMin];
      return !busy.some((b) => overlaps(withBuffer, b));
    })
    .map((t) => timePart(absToDt(t)));
}

export type PlacementProblem = "fechado" | "fora_do_expediente" | "pausa" | "bloqueio" | "ocupado";

/**
 * Um horário EXATO (não precisa estar na grade) cabe neste dia? Mesmas regras do computeSlots, mas
 * devolve o motivo quando não cabe. Usado nas clientes fixas, que repetem o mesmo horário toda vez.
 */
export function checkPlacement(input: Omit<SlotInput, "stepMin" | "now" | "minNoticeMin"> & { time: string }): PlacementProblem | null {
  const { date, hours, durationMin, bufferMin } = input;
  if (!hours || !hours.atende) return "fechado";
  const day0 = dtToAbs(`${date}T00:00`);
  const start = day0 + toMin(input.time);
  const service: Range = [start, start + durationMin];
  if (start < day0 + toMin(hours.abre) || service[1] > day0 + toMin(hours.fecha)) return "fora_do_expediente";
  if (hours.pausa_inicio && hours.pausa_fim && overlaps(service, [day0 + toMin(hours.pausa_inicio), day0 + toMin(hours.pausa_fim)])) {
    return "pausa";
  }
  if (input.blocks.some((b) => overlaps(service, [dtToAbs(b.inicio), dtToAbs(b.fim)]))) return "bloqueio";
  const withBuffer: Range = [start, service[1] + bufferMin];
  if (input.appointments.some((a) => overlaps(withBuffer, [dtToAbs(a.starts_at), dtToAbs(a.blocked_until)]))) return "ocupado";
  return null;
}

/**
 * Intervalos livres do dia numa agenda ("11:12–12:00"), para o resumo do painel: o expediente menos a pausa, os
 * bloqueios, os atendimentos (com o intervalo entre clientes) e o que já passou. Ignora sobras menores que
 * `minMin` (por padrão, o passo da agenda), que não servem para nenhum atendimento.
 */
export function freeWindows(input: Omit<SlotInput, "durationMin" | "minNoticeMin"> & { minMin?: number }): [string, string][] {
  const { date, hours } = input;
  if (!hours || !hours.atende) return [];
  const day0 = dtToAbs(`${date}T00:00`);
  const close = day0 + toMin(hours.fecha);
  const start = Math.max(day0 + toMin(hours.abre), input.now ? dtToAbs(input.now) : -Infinity);
  const obstacles: Range[] = [
    ...input.appointments.map((a): Range => [dtToAbs(a.starts_at), dtToAbs(a.blocked_until)]),
    ...input.blocks.map((b): Range => [dtToAbs(b.inicio), dtToAbs(b.fim)]),
  ];
  if (hours.pausa_inicio && hours.pausa_fim) obstacles.push([day0 + toMin(hours.pausa_inicio), day0 + toMin(hours.pausa_fim)]);
  obstacles.sort((a, b) => a[0] - b[0]);

  const free: Range[] = [];
  let cursor = start;
  for (const [s, e] of obstacles) {
    if (s > cursor) free.push([cursor, Math.min(s, close)]);
    cursor = Math.max(cursor, e);
    if (cursor >= close) break;
  }
  if (cursor < close) free.push([cursor, close]);
  const minMin = input.minMin ?? input.stepMin;
  return free.filter(([s, e]) => e - s >= minMin).map(([s, e]) => [timePart(absToDt(s)), timePart(absToDt(e))]);
}

/** Junta os intervalos livres de várias agendas: um horário está livre se ALGUMA agenda estiver livre nele. */
export function mergeWindows(lists: [string, string][][]): [string, string][] {
  const all = lists.flat().sort((a, b) => a[0].localeCompare(b[0]));
  const out: [string, string][] = [];
  for (const [s, e] of all) {
    const last = out.at(-1);
    if (last && s <= last[1]) last[1] = e > last[1] ? e : last[1];
    else out.push([s, e]);
  }
  return out;
}

/** Texto do horário de um dia ("09:00 às 18:00"). */
export function describeHours(h: BusinessHour) {
  if (!h.atende) return "Fechado";
  const base = `${h.abre} às ${h.fecha}`;
  return h.pausa_inicio && h.pausa_fim ? `${base} (pausa ${h.pausa_inicio}–${h.pausa_fim})` : base;
}
