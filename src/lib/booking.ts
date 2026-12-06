/**
 * Casos de uso do agendamento: listar horários livres, dias com vaga e criar um agendamento.
 * O servidor recalcula tudo; o que vem do navegador é só o pedido.
 *
 * Um atendimento pode ter vários serviços: a duração é a SOMA, e ele acontece inteiro numa agenda
 * (recurso) que faz todos os serviços escolhidos.
 */
import "server-only";
import { checkPlacement, computeSlots, effectiveHours, freeWindows, mergeWindows, type PlacementProblem } from "./availability";
import {
  cancelAppointments,
  createFechamento,
  createRecurrence,
  getActiveServices,
  findActiveBooking,
  getAppointment,
  getRecurrence,
  getRecurrenceRule,
  getClient,
  getServicesByIds,
  getSettings,
  insertAppointment,
  listBlocks,
  listBusinessHours,
  listBusy,
  listClientAppointments,
  listDayExceptions,
  listResources,
  listSeriesAll,
  listSeriesUpcoming,
  listServiceResources,
  replaceAppointmentServices,
  setAppointmentClient,
  setRecurrenceUntil,
  updateAppointmentTimes,
  updateRecurrence,
  upsertClient,
} from "./data";
import { isConflictError } from "./db";
import { buildPackages, packageTitle } from "./finance";
import { MAX_MONTHS, extensionDates, generateDates, untilFromHorizon, untilFromMonths, type Frequency, type Horizon } from "./recurrence";
import { lineOf, sumLines, type ServiceLine } from "./service-lines";
import { DATE_RE, TIME_RE, addDays, addMinutes, daysBetween, daysInMonth, dtToAbs, isValidDate, nowInTz, weekdayOf } from "./time";
import type { Settings } from "./types";

export type BookingError = "servico_invalido" | "data_invalida" | "horario_indisponivel";

/** Primeiro e último dia que a cliente pode escolher. */
export function bookingWindow(settings: Settings) {
  const today = nowInTz(settings.timezone).slice(0, 10);
  return { first: today, last: addDays(today, settings.janela_dias) };
}

/** Os serviços pedidos (ativos, na ordem escolhida) e os recursos que fazem todos eles. */
async function resolveServices(ids: string[]) {
  const services = await getActiveServices(ids);
  if (!services) return null;
  return { lines: services.map(lineOf), resourceIds: await listServiceResources(ids) };
}

/** Tudo o que o cálculo precisa para os dias [from, to] (inclusive), carregado de uma vez. */
async function loadContext(from: string, to: string) {
  const end = addDays(to, 1);
  const [hours, exceptions, busy, blocks] = await Promise.all([
    listBusinessHours(),
    listDayExceptions(from, to),
    listBusy(`${from}T00:00`, `${end}T00:00`),
    listBlocks(`${from}T00:00`, `${end}T00:00`),
  ]);
  return { hours, exceptions, busy, blocks };
}
type Context = Awaited<ReturnType<typeof loadContext>>;

/**
 * Horários livres do dia em cada recurso (na ordem de preferência).
 * Cada recurso tem a própria agenda; bloqueios sem recurso valem para todos.
 */
function slotsByResource(
  ctx: Context,
  date: string,
  resourceIds: string[],
  durationMin: number,
  settings: Settings,
  respectNotice: boolean,
) {
  const dayStart = `${date}T00:00`;
  const dayEnd = `${addDays(date, 1)}T00:00`;
  const busy = ctx.busy.filter((b) => b.starts_at < dayEnd && b.blocked_until > dayStart);
  const blocks = ctx.blocks.filter((b) => b.inicio < dayEnd && b.fim > dayStart);
  const hours = effectiveHours(date, ctx.hours, ctx.exceptions);
  const now = nowInTz(settings.timezone);
  return resourceIds.map((recursoId) => ({
    recursoId,
    slots: computeSlots({
      date,
      hours,
      appointments: busy.filter((b) => b.recurso_id === recursoId),
      blocks: blocks.filter((b) => b.recurso_id === null || b.recurso_id === recursoId),
      // Pelo painel não há "agora": dá para registrar um atendimento que já aconteceu.
      now: respectNotice ? now : undefined,
      minNoticeMin: respectNotice ? settings.antecedencia_horas * 60 : 0,
      durationMin,
      bufferMin: settings.intervalo_minutos,
      stepMin: settings.passo_minutos,
    }),
  }));
}

/** Um horário está livre se QUALQUER recurso que faz os serviços estiver livre nele. */
const unionSlots = (byResource: { slots: string[] }[]) => [...new Set(byResource.flatMap((r) => r.slots))].sort();

/** Horários livres de um dia para os serviços escolhidos (uso público). */
export async function getAvailableSlots(date: string, serviceIds: string[]) {
  if (!isValidDate(date)) return { error: "data_invalida" as const };
  const [settings, resolved] = await Promise.all([getSettings(), resolveServices(serviceIds)]);
  if (!resolved) return { error: "servico_invalido" as const };
  const { first, last } = bookingWindow(settings);
  if (date < first || date > last) return { slots: [] };
  const ctx = await loadContext(date, date);
  const total = sumLines(resolved.lines).duracao_minutos;
  return { slots: unionSlots(slotsByResource(ctx, date, resolved.resourceIds, total, settings, true)) };
}

/** Intervalos livres de hoje em qualquer agenda ativa, a partir de agora (resumo do painel). */
export async function getFreeWindowsToday(date: string) {
  const [settings, resources, ctx] = await Promise.all([getSettings(), listResources(), loadContext(date, date)]);
  const dayEnd = `${addDays(date, 1)}T00:00`;
  const hours = effectiveHours(date, ctx.hours, ctx.exceptions);
  const now = nowInTz(settings.timezone);
  return mergeWindows(
    resources
      .filter((r) => r.ativo)
      .map((r) =>
        freeWindows({
          date,
          hours,
          appointments: ctx.busy.filter((b) => b.recurso_id === r.id && b.starts_at < dayEnd),
          blocks: ctx.blocks.filter((b) => b.recurso_id === null || b.recurso_id === r.id),
          now,
          bufferMin: settings.intervalo_minutos,
          stepMin: settings.passo_minutos,
        }),
      ),
  );
}

/**
 * Horários livres para o painel marcar um atendimento: os mesmos que `createBooking(..., "painel")` aceita
 * (grade, expediente, bloqueios e atendimentos já marcados), sem janela nem antecedência mínima.
 */
export async function getSlotsForManual(date: string, serviceIds: string[]) {
  if (!isValidDate(date)) return { error: "data_invalida" as const };
  const [settings, resolved] = await Promise.all([getSettings(), resolveServices(serviceIds)]);
  if (!resolved) return { error: "servico_invalido" as const };
  const ctx = await loadContext(date, date);
  const total = sumLines(resolved.lines).duracao_minutos;
  return { slots: unionSlots(slotsByResource(ctx, date, resolved.resourceIds, total, settings, false)) };
}

/** Dias do mês (YYYY-MM) com ao menos um horário livre, para habilitar no calendário. */
export async function getAvailableDates(month: string, serviceIds: string[]) {
  const [settings, resolved] = await Promise.all([getSettings(), resolveServices(serviceIds)]);
  if (!resolved) return { error: "servico_invalido" as const };
  const { first, last } = bookingWindow(settings);
  const monthStart = `${month}-01`;
  const from = monthStart > first ? monthStart : first;
  const monthEnd = `${month}-${String(daysInMonth(monthStart)).padStart(2, "0")}`;
  const to = monthEnd < last ? monthEnd : last;
  if (from > to) return { dates: [] };

  const ctx = await loadContext(from, to);
  const total = sumLines(resolved.lines).duracao_minutos;
  const dates: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (unionSlots(slotsByResource(ctx, d, resolved.resourceIds, total, settings, true)).length > 0) dates.push(d);
  }
  return { dates };
}

export interface BookingRequest {
  servicoIds: string[];
  date: string;
  time: string;
  nome: string;
  whatsapp: string;
  email?: string | null;
  observacao: string;
}

/**
 * Cria o agendamento. Pelo site (origem "site") valem a janela, a antecedência mínima e nada no passado;
 * pelo painel a dona pode encaixar alguém para daqui a pouco ou registrar um atendimento que já aconteceu.
 */
export async function createBooking(
  req: BookingRequest,
  origem: "site" | "painel" = "site",
): Promise<{ ok: true; id: string; token: string; lines: ServiceLine[] } | { ok: false; error: BookingError }> {
  const [settings, resolved] = await Promise.all([getSettings(), resolveServices(req.servicoIds)]);
  if (!resolved) return { ok: false, error: "servico_invalido" };
  if (!isValidDate(req.date)) return { ok: false, error: "data_invalida" };
  if (origem === "site") {
    const { first, last } = bookingWindow(settings);
    if (req.date < first || req.date > last) return { ok: false, error: "data_invalida" };
  }

  const total = sumLines(resolved.lines).duracao_minutos;
  const starts_at = `${req.date}T${req.time}`;
  const ends_at = addMinutes(starts_at, total);
  // Mesmo pedido enviado duas vezes (toque duplo, tentativa repetida por falha de rede): devolve o que já foi criado,
  // em vez de dizer "horário ocupado" para quem acabou de agendar com sucesso.
  const jaFeito = async () => {
    const igual = await findActiveBooking(req.whatsapp, starts_at, resolved.lines.map((l) => l.servico_id).filter((id): id is string => Boolean(id)));
    return igual ? ({ ok: true, id: igual.id, token: igual.token, lines: resolved.lines } as const) : null;
  };
  const repetido = await jaFeito();
  if (repetido) return repetido;

  const ctx = await loadContext(req.date, req.date);
  const candidates = slotsByResource(ctx, req.date, resolved.resourceIds, total, settings, origem === "site")
    .filter((r) => r.slots.includes(req.time))
    .map((r) => r.recursoId);
  if (candidates.length === 0) return { ok: false, error: "horario_indisponivel" };
  // Tenta o primeiro recurso livre; se alguém o pegou no mesmo segundo (o banco recusa), tenta o próximo.
  for (const recurso_id of candidates) {
    try {
      const { id, token } = await insertAppointment({
        nome: req.nome,
        whatsapp: req.whatsapp,
        email: req.email,
        servicos: resolved.lines,
        recurso_id,
        starts_at,
        ends_at,
        blocked_until: addMinutes(ends_at, settings.intervalo_minutos),
        observacao: req.observacao,
        origem,
      });
      return { ok: true, id, token, lines: resolved.lines };
    } catch (e) {
      if (!isConflictError(e)) throw e;
    }
  }
  // Dois envios simultâneos do mesmo pedido: o primeiro gravou e o banco recusou o segundo. É o mesmo atendimento.
  return (await jaFeito()) ?? { ok: false, error: "horario_indisponivel" };
}

/* ------------------------------------------------------------------ */
/* Alterar agendamentos (painel)                                       */
/* ------------------------------------------------------------------ */

export type EditError = "nao_encontrado" | "data_invalida" | "servico_invalido" | "bloqueado" | "conflito" | "cliente_invalida";

const ACTIVE = new Set(["agendado", "concluido"]);

/** Bloqueio (da agenda do atendimento ou de todas) que encosta em [inicio, fim). */
async function blockIn(inicio: string, fim: string, recursoId: string) {
  const blocks = await listBlocks(inicio, fim);
  return blocks.find((b) => b.recurso_id === null || b.recurso_id === recursoId) ?? null;
}

/**
 * Horários livres para REMARCAR um atendimento num dia: mesma duração, mesma agenda, sem contar o
 * próprio atendimento como ocupado. Sem antecedência mínima (é o painel).
 */
export async function getSlotsForAppointment(id: string, date: string) {
  if (!isValidDate(date)) return [];
  const [settings, current] = await Promise.all([getSettings(), getAppointment(id)]);
  if (!current) return [];
  const ctx = await loadContext(date, date);
  const semEle = { ...ctx, busy: ctx.busy.filter((b) => b.id !== id) };
  const [r] = slotsByResource(semEle, date, [current.recurso_id], current.duracao_minutos, settings, false);
  return r.slots;
}

/**
 * Remarca. O painel pode encaixar fora da grade (até fora do expediente), mas nunca em cima de um
 * bloqueio nem de outro atendimento (a constraint do banco confere).
 */
export async function rescheduleAppointment(id: string, date: string, time: string): Promise<{ ok: true } | { ok: false; error: EditError }> {
  if (!DATE_RE.test(date) || !isValidDate(date) || !TIME_RE.test(time)) return { ok: false, error: "data_invalida" };
  const [settings, current] = await Promise.all([getSettings(), getAppointment(id)]);
  if (!current) return { ok: false, error: "nao_encontrado" };
  const starts_at = `${date}T${time}`;
  const ends_at = addMinutes(starts_at, current.duracao_minutos);
  if (ACTIVE.has(current.status) && (await blockIn(starts_at, ends_at, current.recurso_id))) return { ok: false, error: "bloqueado" };
  try {
    await updateAppointmentTimes(id, { starts_at, ends_at, blocked_until: addMinutes(ends_at, settings.intervalo_minutos) });
  } catch (e) {
    if (isConflictError(e)) return { ok: false, error: "conflito" };
    throw e;
  }
  return { ok: true };
}

/**
 * Troca os serviços. Os que o atendimento já tinha ficam com o preço e a duração DA ÉPOCA; os novos
 * vêm do catálogo (ativos ou não). O fim é recalculado a partir do mesmo início. `precoCentavos`
 * ajusta o valor cobrado (desconto, acréscimo); sem ele, vale a soma.
 */
export async function changeAppointmentServices(
  id: string,
  serviceIds: string[],
  precoCentavos: number | null,
): Promise<{ ok: true } | { ok: false; error: EditError }> {
  const [settings, current] = await Promise.all([getSettings(), getAppointment(id)]);
  if (!current) return { ok: false, error: "nao_encontrado" };
  const ids = [...new Set(serviceIds)];
  if (ids.length === 0) return { ok: false, error: "servico_invalido" };
  const novos = ids.filter((sid) => !current.servicos.some((l) => l.servico_id === sid));
  const catalogo = novos.length ? await getServicesByIds(novos) : [];
  if (!catalogo) return { ok: false, error: "servico_invalido" };
  const lines: ServiceLine[] = ids.map(
    (sid) => current.servicos.find((l) => l.servico_id === sid) ?? lineOf(catalogo.find((c) => c.id === sid)!),
  );
  const total = sumLines(lines);
  const ends_at = addMinutes(current.starts_at, total.duracao_minutos);
  if (ACTIVE.has(current.status) && (await blockIn(current.starts_at, ends_at, current.recurso_id))) return { ok: false, error: "bloqueado" };
  try {
    await replaceAppointmentServices(id, {
      servicos: lines,
      preco_centavos: precoCentavos ?? total.preco_centavos,
      ends_at,
      blocked_until: addMinutes(ends_at, settings.intervalo_minutos),
    });
  } catch (e) {
    if (isConflictError(e)) return { ok: false, error: "conflito" };
    throw e;
  }
  return { ok: true };
}

/** Passa o atendimento para outra cliente (marcou no nome errado, ou foi outra pessoa no lugar). */
export async function changeAppointmentClient(id: string, clientId: string): Promise<{ ok: true } | { ok: false; error: EditError }> {
  const [settings, current] = await Promise.all([getSettings(), getAppointment(id)]);
  if (!current) return { ok: false, error: "nao_encontrado" };
  if (!(await getClient(clientId, nowInTz(settings.timezone)))) return { ok: false, error: "cliente_invalida" };
  await setAppointmentClient(id, clientId);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Clientes fixas (agendamento recorrente)                             */
/* ------------------------------------------------------------------ */

const PROBLEM_TEXT: Record<PlacementProblem, string> = {
  fechado: "Não há atendimento neste dia",
  fora_do_expediente: "Fora do horário de atendimento",
  pausa: "Cai na pausa do dia",
  bloqueio: "Período bloqueado na agenda",
  ocupado: "Já existe outro atendimento neste horário",
};

/**
 * Esse horário cabe nesta data, nesta agenda? Devolve o MOTIVO em português (ou null se cabe).
 * `ignoreIds`: atendimentos que estão sendo movidos agora e, por isso, não contam como ocupados.
 */
function whyNotFit(
  ctx: Context,
  settings: Settings,
  now: string,
  o: { date: string; time: string; durationMin: number; recursoId: string },
  ignoreIds?: Set<string>,
): string | null {
  if (dtToAbs(`${o.date}T${o.time}`) < dtToAbs(now)) return "Esse horário já passou";
  const dayStart = `${o.date}T00:00`;
  const dayEnd = `${addDays(o.date, 1)}T00:00`;
  const blocks = ctx.blocks.filter((b) => b.inicio < dayEnd && b.fim > dayStart && (b.recurso_id === null || b.recurso_id === o.recursoId));
  const problem = checkPlacement({
    date: o.date,
    time: o.time,
    durationMin: o.durationMin,
    bufferMin: settings.intervalo_minutos,
    hours: effectiveHours(o.date, ctx.hours, ctx.exceptions),
    appointments: ctx.busy.filter(
      (b) => b.recurso_id === o.recursoId && b.starts_at < dayEnd && b.blocked_until > dayStart && !ignoreIds?.has(b.id),
    ),
    blocks,
  });
  if (problem === "bloqueio") {
    const start = dtToAbs(`${o.date}T${o.time}`);
    const b = blocks.find((x) => dtToAbs(x.inicio) < start + o.durationMin && dtToAbs(x.fim) > start);
    if (b?.motivo) return `Bloqueado na agenda (${b.motivo})`;
  }
  return problem ? PROBLEM_TEXT[problem] : null;
}

export interface RecurrenceInput {
  nome: string;
  whatsapp: string;
  email?: string | null;
  servicoIds: string[];
  /** Data do primeiro atendimento: define o dia da semana. */
  data: string;
  horario: string;
  frequencia: Frequency;
  horizonte: Horizon;
  observacao: string;
}

export type RecurrenceOutcome =
  | { status: "created"; criados: number; ignorados: { data: string; motivo: string }[] }
  | { status: "conflicts"; conflitos: { data: string; motivo: string }[]; total: number }
  | { status: "error"; error: "servico_invalido" | "data_invalida" | "nenhuma_livre" };

/**
 * Cria uma cliente fixa: grava a regra e gera os atendimentos do período.
 *  - Todas as datas cabem: cria tudo.
 *  - Alguma não cabe e `ignorarConflitos` é falso: NÃO cria nada e devolve as datas com o motivo.
 *  - `ignorarConflitos`: cria só as que cabem (e diz quais ficaram de fora).
 */
export async function createRecurringBooking(input: RecurrenceInput, ignorarConflitos = false): Promise<RecurrenceOutcome> {
  if (!DATE_RE.test(input.data) || !isValidDate(input.data) || !TIME_RE.test(input.horario)) return { status: "error", error: "data_invalida" };
  const ids = [...new Set(input.servicoIds)];
  const [settings, services, resourceIds] = await Promise.all([getSettings(), getServicesByIds(ids), listServiceResources(ids)]);
  if (!services || ids.length === 0 || resourceIds.length === 0) return { status: "error", error: "servico_invalido" };
  const lines = services.map(lineOf);
  const total = sumLines(lines);
  const recursoId = resourceIds[0];
  const until = untilFromHorizon(input.data, input.horizonte);
  const dates = generateDates(input.data, input.frequencia, until);
  const now = nowInTz(settings.timezone);
  const ctx = await loadContext(dates[0], dates[dates.length - 1]);
  const evaluated = dates.map((data) => ({
    data,
    motivo: whyNotFit(ctx, settings, now, { date: data, time: input.horario, durationMin: total.duracao_minutos, recursoId }),
  }));
  const conflitos = evaluated.filter((e): e is { data: string; motivo: string } => e.motivo !== null);
  if (conflitos.length > 0 && !ignorarConflitos) return { status: "conflicts", conflitos, total: dates.length };
  const livres = evaluated.filter((e) => e.motivo === null);
  if (livres.length === 0) return { status: "error", error: "nenhuma_livre" };

  const cliente = await upsertClient(input);
  const regra = await createRecurrence({
    cliente_id: cliente.id,
    recurso_id: recursoId,
    servicos: lines,
    preco_centavos: total.preco_centavos,
    frequencia: input.frequencia,
    dia_semana: weekdayOf(input.data),
    horario: input.horario,
    inicio: input.data,
    ate: until,
    observacao: input.observacao,
    cobranca: cliente.cobranca_padrao,
  });
  const ignorados = [...conflitos];
  let criados = 0;
  for (const { data } of livres) {
    const starts_at = `${data}T${input.horario}`;
    const ends_at = addMinutes(starts_at, total.duracao_minutos);
    try {
      await insertAppointment({
        nome: input.nome,
        whatsapp: input.whatsapp,
        email: input.email,
        servicos: lines,
        recurso_id: recursoId,
        starts_at,
        ends_at,
        blocked_until: addMinutes(ends_at, settings.intervalo_minutos),
        observacao: input.observacao,
        origem: "painel",
        recorrencia_id: regra,
        cobranca: cliente.cobranca_padrao,
      });
      criados++;
    } catch (e) {
      // Alguém ocupou o horário entre a conferência e a gravação: a constraint do banco barrou.
      if (!isConflictError(e)) throw e;
      ignorados.push({ data, motivo: "O horário foi ocupado agora há pouco" });
    }
  }
  if (criados === 0) {
    await updateRecurrence(regra, { ativa: false });
    return { status: "error", error: "nenhuma_livre" };
  }
  return { status: "created", criados, ignorados: ignorados.sort((a, b) => a.data.localeCompare(b.data)) };
}

export type SeriesOutcome =
  | { status: "done"; alterados: number; mantidos: { data: string; motivo: string }[] }
  | { status: "conflicts"; conflitos: { data: string; novaData: string; motivo: string }[] }
  | { status: "error"; error: "nao_encontrado" | "nao_e_fixa" | "data_invalida" };

/**
 * "Remarcar este e os próximos": move o atendimento escolhido para a nova data e horário e desloca os
 * seguintes da mesma regra pelo mesmo número de dias (no novo horário). Concluídos, cancelados e o
 * passado nunca mudam. Com conflito e sem `ignorarConflitos`, nada muda e as datas voltam com o motivo.
 */
export async function rescheduleSeries(id: string, date: string, time: string, ignorarConflitos = false): Promise<SeriesOutcome> {
  if (!DATE_RE.test(date) || !isValidDate(date) || !TIME_RE.test(time)) return { status: "error", error: "data_invalida" };
  const [settings, current] = await Promise.all([getSettings(), getAppointment(id)]);
  if (!current) return { status: "error", error: "nao_encontrado" };
  if (!current.recorrencia_id) return { status: "error", error: "nao_e_fixa" };
  const rows = await listSeriesUpcoming(current.recorrencia_id, current.starts_at);
  if (!rows.some((r) => r.id === id)) rows.unshift(current);

  const delta = daysBetween(current.starts_at.slice(0, 10), date);
  const moving = new Set(rows.map((r) => r.id));
  const targets = rows.map((r) => ({ row: r, novaData: addDays(r.starts_at.slice(0, 10), delta) }));
  const novas = targets.map((t) => t.novaData).sort();
  const ctx = await loadContext(novas[0], novas[novas.length - 1]);
  const now = nowInTz(settings.timezone);
  const evaluated = targets.map((t) => ({
    ...t,
    motivo: whyNotFit(ctx, settings, now, { date: t.novaData, time, durationMin: t.row.duracao_minutos, recursoId: current.recurso_id }, moving),
  }));
  const conflitos = evaluated.filter((e) => e.motivo);
  if (conflitos.length > 0 && !ignorarConflitos) {
    return { status: "conflicts", conflitos: conflitos.map((e) => ({ data: e.row.starts_at.slice(0, 10), novaData: e.novaData, motivo: e.motivo! })) };
  }

  const mantidos = conflitos.map((e) => ({ data: e.row.starts_at.slice(0, 10), motivo: e.motivo! }));
  // Ordem que não esbarra nos próprios atendimentos: indo para frente, do último ao primeiro.
  const toMove = evaluated.filter((e) => !e.motivo).sort((a, b) => (delta > 0 ? -1 : 1) * a.row.starts_at.localeCompare(b.row.starts_at));
  let alterados = 0;
  let moveuEste = false;
  for (const e of toMove) {
    const starts_at = `${e.novaData}T${time}`;
    const ends_at = addMinutes(starts_at, e.row.duracao_minutos);
    try {
      await updateAppointmentTimes(e.row.id, { starts_at, ends_at, blocked_until: addMinutes(ends_at, settings.intervalo_minutos) });
      alterados++;
      if (e.row.id === id) moveuEste = true;
    } catch (err) {
      if (!isConflictError(err)) throw err;
      mantidos.push({ data: e.row.starts_at.slice(0, 10), motivo: "O horário foi ocupado agora há pouco" });
    }
  }
  if (moveuEste) await updateRecurrence(current.recorrencia_id, { dia_semana: weekdayOf(date), horario: time });
  return { status: "done", alterados, mantidos: mantidos.sort((a, b) => a.data.localeCompare(b.data)) };
}

/** "Cancelar este e os próximos": cancela daqui para frente e encerra a regra. O passado fica. */
export async function cancelSeriesFrom(id: string) {
  const current = await getAppointment(id);
  if (!current?.recorrencia_id) return 0;
  const rows = await listSeriesUpcoming(current.recorrencia_id, current.starts_at);
  const ids = rows.map((r) => r.id);
  if (current.status === "agendado" && !ids.includes(id)) ids.push(id);
  if (ids.length) await cancelAppointments(ids);
  await updateRecurrence(current.recorrencia_id, { ativa: false });
  return ids.length;
}

/** Encerra a cliente fixa pela ficha: cancela só os atendimentos que ainda vão acontecer. */
export async function endRecurrence(recurrenceId: string) {
  const settings = await getSettings();
  const now = nowInTz(settings.timezone);
  if (!(await getRecurrence(recurrenceId, now))) return 0;
  const rows = await listSeriesUpcoming(recurrenceId, now);
  if (rows.length) await cancelAppointments(rows.map((r) => r.id));
  await updateRecurrence(recurrenceId, { ativa: false });
  return rows.length;
}

export interface RecurrencePlan {
  inicio: string;
  ateAtual: string;
  ateNovo: string;
  /** Datas novas que cabem na agenda. */
  adicionar: string[];
  /** Datas novas que NÃO cabem, com o motivo. */
  conflitos: { data: string; motivo: string }[];
  /** Horários futuros que ainda estão agendados e passam do novo fim (só quando a duração diminui). */
  cancelar: { id: string; data: string }[];
}

export type RecurrencePlanOutcome =
  | { status: "ok"; plan: RecurrencePlan }
  | { status: "error"; error: "nao_encontrada" | "encerrada" | "data_invalida" | "sem_mudanca" | "muito_longe" | "no_passado" };

/**
 * Prévia (não grava nada) de mudar até quando a cliente fixa vale. O período total conta a partir do INÍCIO
 * original da regra.
 *  - Aumentar: continua do último horário da série e só cria o que passa do fim atual, sem repetir datas.
 *  - Diminuir: lista os horários futuros ainda agendados que passam do novo fim. Os já realizados e os do
 *    passado nunca entram. Remarcações e cancelamentos individuais da série são preservados.
 */
export async function planRecurrenceUntil(id: string, ateNovo: string): Promise<RecurrencePlanOutcome> {
  if (!DATE_RE.test(ateNovo) || !isValidDate(ateNovo)) return { status: "error", error: "data_invalida" };
  const [settings, rule] = await Promise.all([getSettings(), getRecurrenceRule(id)]);
  if (!rule) return { status: "error", error: "nao_encontrada" };
  if (!rule.ativa) return { status: "error", error: "encerrada" };
  const now = nowInTz(settings.timezone);
  if (ateNovo < rule.inicio || ateNovo < now.slice(0, 10)) return { status: "error", error: "no_passado" };
  if (ateNovo > untilFromMonths(rule.inicio, MAX_MONTHS)) return { status: "error", error: "muito_longe" };
  if (ateNovo === rule.ate) return { status: "error", error: "sem_mudanca" };
  const base = { inicio: rule.inicio, ateAtual: rule.ate, ateNovo };

  const rows = await listSeriesAll(id);
  if (ateNovo < rule.ate) {
    const cancelar = rows
      .filter((r) => r.status === "agendado" && r.data > ateNovo && `${r.data}T${r.horario}` >= now)
      .map((r) => ({ id: r.id, data: r.data }));
    return { status: "ok", plan: { ...base, adicionar: [], conflitos: [], cancelar } };
  }

  // O último horário da série no dia da semana da regra (um horário movido para outro dia não serve de base).
  const noDia = rows.filter((r) => weekdayOf(r.data) === rule.dia_semana && r.data <= rule.ate);
  const anchor = noDia.length ? noDia[noDia.length - 1].data : rule.inicio;
  const jaTem = new Set(rows.filter((r) => r.status !== "cancelado").map((r) => r.data));
  const datas = extensionDates(anchor, rule.frequencia, rule.ate, ateNovo).filter((d) => !jaTem.has(d) && `${d}T${rule.horario}` >= now);

  const ctx = datas.length ? await loadContext(datas[0], datas[datas.length - 1]) : null;
  const avaliadas = datas.map((data) => ({
    data,
    motivo: whyNotFit(ctx!, settings, now, { date: data, time: rule.horario, durationMin: rule.duracao_minutos, recursoId: rule.recurso_id }),
  }));
  return {
    status: "ok",
    plan: {
      ...base,
      adicionar: avaliadas.filter((e) => e.motivo === null).map((e) => e.data),
      conflitos: avaliadas.filter((e): e is { data: string; motivo: string } => e.motivo !== null),
      cancelar: [],
    },
  };
}

export type RecurrenceChangeOutcome =
  | { status: "done"; criados: number; cancelados: number; ignorados: { data: string; motivo: string }[] }
  | { status: "conflicts"; conflitos: { data: string; motivo: string }[] }
  | Extract<RecurrencePlanOutcome, { status: "error" }>;

/**
 * Aplica a mudança de "Editar recorrência" na MESMA regra: cria os horários que faltam (ou cancela os que
 * passam do novo fim) e guarda o novo fim. Com datas que não cabem e sem `ignorarConflitos`, nada muda.
 */
export async function changeRecurrenceUntil(id: string, ateNovo: string, ignorarConflitos = false): Promise<RecurrenceChangeOutcome> {
  const planned = await planRecurrenceUntil(id, ateNovo);
  if (planned.status === "error") return planned;
  const { plan } = planned;
  if (plan.conflitos.length > 0 && !ignorarConflitos) return { status: "conflicts", conflitos: plan.conflitos };
  const [settings, rule] = await Promise.all([getSettings(), getRecurrenceRule(id)]);
  if (!rule) return { status: "error", error: "nao_encontrada" };

  const ignorados = [...plan.conflitos];
  let criados = 0;
  for (const data of plan.adicionar) {
    const starts_at = `${data}T${rule.horario}`;
    const ends_at = addMinutes(starts_at, rule.duracao_minutos);
    try {
      await insertAppointment({
        nome: rule.nome,
        whatsapp: rule.whatsapp,
        email: rule.email,
        servicos: rule.servicos,
        recurso_id: rule.recurso_id,
        starts_at,
        ends_at,
        blocked_until: addMinutes(ends_at, settings.intervalo_minutos),
        observacao: rule.observacao,
        origem: "painel",
        recorrencia_id: rule.id,
        cobranca: rule.cobranca,
      });
      criados++;
    } catch (e) {
      if (!isConflictError(e)) throw e;
      ignorados.push({ data, motivo: "O horário foi ocupado agora há pouco" });
    }
  }
  if (plan.cancelar.length) await cancelAppointments(plan.cancelar.map((c) => c.id));
  await setRecurrenceUntil(id, ateNovo);
  return { status: "done", criados, cancelados: plan.cancelar.length, ignorados: ignorados.sort((a, b) => a.data.localeCompare(b.data)) };
}

/* ------------------------------------------------------------------ */
/* Financeiro: fechamento do pacote                                    */
/* ------------------------------------------------------------------ */

/**
 * "Fazer fechamento": junta num fechamento todos os atendimentos de pacote da cliente que já foram
 * realizados e ainda estão soltos. Os que ainda vão acontecer ficam para o próximo.
 */
export async function closePackage(clienteId: string): Promise<{ ok: true; titulo: string; itens: number } | { ok: false; error: "nada_para_fechar" | "concorrencia" }> {
  const settings = await getSettings();
  const now = nowInTz(settings.timezone);
  const { atual } = buildPackages(await listClientAppointments(clienteId), [], now);
  if (atual.length === 0) return { ok: false, error: "nada_para_fechar" };
  const titulo = packageTitle(atual);
  const id = await createFechamento(clienteId, titulo, atual.map((a) => a.id));
  return id ? { ok: true, titulo, itens: atual.length } : { ok: false, error: "concorrencia" };
}
