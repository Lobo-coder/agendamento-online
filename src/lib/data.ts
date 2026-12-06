/**
 * Todas as leituras e escritas do banco ficam aqui. Telas, rotas da API e server actions
 * chamam estas funções; ninguém mais escreve SQL.
 */
import "server-only";
import { query } from "./db";
import type { Fechamento } from "./finance";
import { joinNames, sumLines, type ServiceLine } from "./service-lines";
import type {
  GalleryPhoto,
  Appointment,
  AppointmentStatus,
  Block,
  BusinessHour,
  ClientDetail,
  ClientSummary,
  DayException,
  Billing,
  Recurrence,
  PublicService,
  Resource,
  Service,
  Settings,
} from "./types";

const HM = (col: string) => `to_char(${col}, 'HH24:MI')`;
const DT = (col: string) => `to_char(${col}, 'YYYY-MM-DD"T"HH24:MI')`;

/* ---------- configurações ---------- */

export async function getSettings(): Promise<Settings> {
  const [row] = await query<Settings>("select * from configuracoes where id = 1");
  return row;
}

export async function updateSettings(s: Omit<Settings, "timezone">) {
  await query(
    `update configuracoes set
       nome_negocio = $1, slogan = $2, hero_titulo = $3, hero_subtitulo = $4, sobre = $5,
       whatsapp = $6, instagram = $7, endereco = $8, mapa_url = $9, aviso_agendamento = $10,
       intervalo_minutos = $11, passo_minutos = $12, antecedencia_horas = $13, janela_dias = $14,
       msg_agendamento = $15, msg_lembrete = $16, rotulo_recurso = $17, msg_semana = $18
     where id = 1`,
    [
      s.nome_negocio, s.slogan, s.hero_titulo, s.hero_subtitulo, s.sobre,
      s.whatsapp, s.instagram, s.endereco, s.mapa_url, s.aviso_agendamento,
      s.intervalo_minutos, s.passo_minutos, s.antecedencia_horas, s.janela_dias,
      s.msg_agendamento, s.msg_lembrete, s.rotulo_recurso, s.msg_semana,
    ],
  );
}

/* ---------- recursos (profissionais, quadras, salas) ---------- */

export function listResources() {
  return query<Resource>("select id, nome, ativo, ordem from recursos order by ordem, nome");
}

export async function createResource(r: Omit<Resource, "id">) {
  await query("insert into recursos (nome, ativo, ordem) values ($1, $2, $3)", [r.nome, r.ativo, r.ordem]);
}

export async function updateResource(id: string, r: Omit<Resource, "id">) {
  await query("update recursos set nome = $2, ativo = $3, ordem = $4 where id = $1", [id, r.nome, r.ativo, r.ordem]);
}

/** Apaga se nunca teve agendamento; se tem histórico, só desativa. */
export async function deleteResource(id: string) {
  const [used] = await query<{ n: number }>("select count(*)::int as n from agendamentos where recurso_id = $1", [id]);
  if (used.n > 0) {
    await query("update recursos set ativo = false where id = $1", [id]);
    return "desativado" as const;
  }
  await query("delete from recursos where id = $1", [id]);
  return "apagado" as const;
}

/**
 * Recursos ATIVOS que fazem TODOS os serviços pedidos, na ordem de preferência (o primeiro livre é o
 * escolhido). Um atendimento com vários serviços acontece inteiro na mesma agenda.
 */
export async function listServiceResources(serviceIds: string[]) {
  const rows = await query<{ id: string }>(
    `select r.id from recursos r
      where r.ativo
        and (select count(distinct sr.servico_id) from servico_recursos sr
              where sr.recurso_id = r.id and sr.servico_id = any($1::uuid[])) = $2
      order by r.ordem, r.nome`,
    [serviceIds, new Set(serviceIds).size],
  );
  return rows.map((r) => r.id);
}

/* ---------- serviços ---------- */

export function listPublicServices() {
  return query<PublicService>(
    "select id, nome, descricao, preco_centavos, duracao_minutos, foto_url from servicos where ativo order by ordem, nome",
  );
}

export function listAllServices() {
  return query<Service>(
    `select s.id, s.nome, s.descricao, s.preco_centavos, s.duracao_minutos, s.foto_url, s.ativo, s.ordem,
            array(select sr.recurso_id::text from servico_recursos sr where sr.servico_id = s.id) as recursos
       from servicos s order by s.ordem, s.nome`,
  );
}

/** Serviços ativos com os ids pedidos, na ordem pedida. Se algum não existir ou estiver inativo, null. */
export async function getActiveServices(ids: string[]) {
  if (ids.length === 0) return null;
  const rows = await query<PublicService>(
    "select id, nome, descricao, preco_centavos, duracao_minutos, foto_url from servicos where id = any($1::uuid[]) and ativo",
    [ids],
  );
  const list = ids.map((id) => rows.find((r) => r.id === id));
  return list.every((s) => s !== undefined) ? (list as PublicService[]) : null;
}

type ServiceInput = Omit<Service, "id">;

async function setServiceResources(serviceId: string, resourceIds: string[]) {
  await query("delete from servico_recursos where servico_id = $1 and not (recurso_id = any($2::uuid[]))", [
    serviceId,
    resourceIds,
  ]);
  await query(
    `insert into servico_recursos (servico_id, recurso_id)
     select $1, r.id from recursos r where r.id = any($2::uuid[])
     on conflict do nothing`,
    [serviceId, resourceIds],
  );
}

export async function createService(s: ServiceInput) {
  const [row] = await query<{ id: string }>(
    "insert into servicos (nome, descricao, preco_centavos, duracao_minutos, ativo, ordem, foto_url) values ($1, $2, $3, $4, $5, $6, $7) returning id",
    [s.nome, s.descricao, s.preco_centavos, s.duracao_minutos, s.ativo, s.ordem, s.foto_url],
  );
  await setServiceResources(row.id, s.recursos);
}

/** A foto antiga do serviço (para apagar do armazenamento quando ela é trocada). */
export async function getServicePhoto(id: string) {
  const [row] = await query<{ foto_url: string | null }>("select foto_url from servicos where id = $1", [id]);
  return row?.foto_url ?? null;
}

export async function updateService(id: string, s: ServiceInput) {
  await query(
    "update servicos set nome = $2, descricao = $3, preco_centavos = $4, duracao_minutos = $5, ativo = $6, ordem = $7, foto_url = $8 where id = $1",
    [id, s.nome, s.descricao, s.preco_centavos, s.duracao_minutos, s.ativo, s.ordem, s.foto_url],
  );
  await setServiceResources(id, s.recursos);
}

/* ---------- galeria ---------- */

export function listGallery() {
  return query<GalleryPhoto>("select id, url, alt, ordem from galeria order by ordem, criado_em");
}

/** A nova foto entra no fim. */
export async function addGalleryPhoto(url: string, alt: string) {
  await query("insert into galeria (url, alt, ordem) select $1, $2, coalesce(max(ordem), 0) + 1 from galeria", [url, alt]);
}

/** Devolve a url da foto apagada (para limpar o armazenamento), ou null se ela não existia. */
export async function deleteGalleryPhoto(id: string) {
  const [row] = await query<{ url: string }>("delete from galeria where id = $1 returning url", [id]);
  return row?.url ?? null;
}

/** Sobe ou desce a foto trocando de lugar com a vizinha; as posições são renumeradas para não haver empates. */
export async function moveGalleryPhoto(id: string, dir: "up" | "down") {
  const rows = await query<{ id: string }>("select id from galeria order by ordem, criado_em");
  const i = rows.findIndex((r) => r.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= rows.length) return;
  const ids = rows.map((r) => r.id);
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await query("update galeria g set ordem = x.pos from (select id, ord::int as pos from unnest($1::uuid[]) with ordinality as t(id, ord)) x where g.id = x.id", [ids]);
}

/** Apaga se nunca foi agendado; se tem histórico, só desativa (o histórico continua íntegro). */
export async function deleteService(id: string) {
  const [used] = await query<{ n: number }>(
    `select ((select count(*) from agendamentos where servico_id = $1)
           + (select count(*) from agendamento_servicos where servico_id = $1))::int as n`,
    [id],
  );
  if (used.n > 0) {
    await query("update servicos set ativo = false where id = $1", [id]);
    return "desativado" as const;
  }
  await query("delete from servicos where id = $1", [id]);
  return "apagado" as const;
}

/* ---------- horário de funcionamento ---------- */

export function listBusinessHours() {
  return query<BusinessHour>(
    `select dia_semana, atende, ${HM("abre")} as abre, ${HM("fecha")} as fecha,
            ${HM("pausa_inicio")} as pausa_inicio, ${HM("pausa_fim")} as pausa_fim
       from horarios_funcionamento order by dia_semana`,
  );
}

export async function saveBusinessHours(hours: BusinessHour[]) {
  for (const h of hours) {
    await query(
      `insert into horarios_funcionamento (dia_semana, atende, abre, fecha, pausa_inicio, pausa_fim)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (dia_semana) do update set atende = $2, abre = $3, fecha = $4, pausa_inicio = $5, pausa_fim = $6`,
      [h.dia_semana, h.atende, h.abre, h.fecha, h.pausa_inicio, h.pausa_fim],
    );
  }
}

/* ---------- dias especiais ---------- */

/** Dias especiais entre as datas (inclusive), em ordem. */
export function listDayExceptions(from: string, to: string) {
  return query<DayException>(
    `select to_char(data, 'YYYY-MM-DD') as data, ${HM("abre")} as abre, ${HM("fecha")} as fecha, motivo
       from excecoes_dia where data between $1 and $2 order by data`,
    [from, to],
  );
}

/** Cria ou substitui o horário especial da data (uma data tem no máximo um). */
export async function saveDayException(e: DayException) {
  await query(
    `insert into excecoes_dia (data, abre, fecha, motivo) values ($1, $2, $3, $4)
     on conflict (data) do update set abre = $2, fecha = $3, motivo = $4`,
    [e.data, e.abre, e.fecha, e.motivo],
  );
}

export async function deleteDayException(data: string) {
  await query("delete from excecoes_dia where data = $1", [data]);
}

/* ---------- bloqueios ---------- */

/** Bloqueios que encostam no período [from, to). */
export function listBlocks(from: string, to: string) {
  return query<Block>(
    `select id, recurso_id, ${DT("inicio")} as inicio, ${DT("fim")} as fim, motivo
       from bloqueios where inicio < $2 and fim > $1 order by inicio`,
    [from, to],
  );
}

export async function createBlock(b: Omit<Block, "id">) {
  await query("insert into bloqueios (recurso_id, inicio, fim, motivo) values ($1, $2, $3, $4)", [
    b.recurso_id,
    b.inicio,
    b.fim,
    b.motivo,
  ]);
}

export async function deleteBlock(id: string) {
  await query("delete from bloqueios where id = $1", [id]);
}

/* ---------- agendamentos ---------- */

/** Períodos ocupados (só ativos) que encostam em [from, to). */
export function listBusy(from: string, to: string) {
  return query<{ id: string; recurso_id: string; starts_at: string; blocked_until: string }>(
    `select id, recurso_id, ${DT("starts_at")} as starts_at, ${DT("blocked_until")} as blocked_until
       from agendamentos
      where status in ('agendado', 'concluido') and starts_at < $2 and blocked_until > $1`,
    [from, to],
  );
}

const APPOINTMENT_COLS = `a.id, a.cliente_id, ${DT("a.starts_at")} as starts_at, ${DT("a.ends_at")} as ends_at, a.status,
            a.servico_nome, a.preco_centavos, a.duracao_minutos, a.observacao, a.origem,
            to_char(a.lembrete_enviado_em, 'YYYY-MM-DD"T"HH24:MI') as lembrete_enviado_em, a.recorrencia_id,
            a.cobranca, ${DT("a.pago_em")} as pago_em, a.fechamento_id, f.titulo as fechamento_titulo,
            ${DT("f.pago_em")} as fechamento_pago_em,
            r.nome as recurso_nome, c.nome as cliente_nome, c.whatsapp as cliente_whatsapp
       from agendamentos a
       join clientes c on c.id = a.cliente_id
       join recursos r on r.id = a.recurso_id
       left join fechamentos f on f.id = a.fechamento_id`;

/** Um agendamento com a agenda (recurso) e os serviços dele, na ordem. Atendimento antigo sem linhas vira 1 linha. */
export async function getAppointment(id: string): Promise<(Appointment & { recurso_id: string; servicos: ServiceLine[] }) | null> {
  const [row] = await query<Appointment & { recurso_id: string }>(`select ${APPOINTMENT_COLS.replace("a.id,", "a.id, a.recurso_id,")} where a.id = $1`, [id]);
  if (!row) return null;
  const lines = await query<ServiceLine>(
    "select servico_id, nome, preco_centavos, duracao_minutos from agendamento_servicos where agendamento_id = $1 order by ordem",
    [id],
  );
  return {
    ...row,
    servicos: lines.length
      ? lines
      : [{ servico_id: null, nome: row.servico_nome, preco_centavos: row.preco_centavos, duracao_minutos: row.duracao_minutos }],
  };
}

/** Serviços com os ids pedidos, ativos ou não (o painel pode usar um serviço desativado), na ordem pedida. */
export async function getServicesByIds(ids: string[]) {
  const rows = await query<PublicService>(
    "select id, nome, descricao, preco_centavos, duracao_minutos from servicos where id = any($1::uuid[])",
    [ids],
  );
  const list = ids.map((id) => rows.find((r) => r.id === id));
  return list.every((s) => s !== undefined) ? (list as PublicService[]) : null;
}

/** Muda início, fim e período ocupado. A constraint anti-conflito do banco tem a última palavra. */
export async function updateAppointmentTimes(id: string, t: { starts_at: string; ends_at: string; blocked_until: string }) {
  // Mudou o horário: o lembrete que já foi enviado ficou desatualizado.
  await query("update agendamentos set starts_at = $2, ends_at = $3, blocked_until = $4, lembrete_enviado_em = null where id = $1", [
    id,
    t.starts_at,
    t.ends_at,
    t.blocked_until,
  ]);
}

/**
 * Troca os serviços do atendimento e recalcula os totais e o fim, num único comando: se a constraint
 * anti-conflito recusar (o atendimento ficou mais longo e bateu em outro), nada muda.
 */
export async function replaceAppointmentServices(
  id: string,
  a: { servicos: ServiceLine[]; preco_centavos: number; ends_at: string; blocked_until: string },
) {
  const total = sumLines(a.servicos);
  await query(
    `with ag as (
       update agendamentos set servico_id = $2, servico_nome = $3, preco_centavos = $4, duracao_minutos = $5,
                               ends_at = $6, blocked_until = $7, lembrete_enviado_em = null
        where id = $1 returning id
     ), apagar as (
       delete from agendamento_servicos where agendamento_id = $1
     )
     insert into agendamento_servicos (agendamento_id, servico_id, nome, preco_centavos, duracao_minutos, ordem)
     select ag.id, l.servico_id, l.nome, l.preco_centavos, l.duracao_minutos, l.ordem - 1
       from ag, unnest($8::uuid[], $9::text[], $10::int[], $11::int[])
                with ordinality as l(servico_id, nome, preco_centavos, duracao_minutos, ordem)`,
    [
      id, a.servicos[0].servico_id, joinNames(a.servicos), a.preco_centavos, total.duracao_minutos, a.ends_at, a.blocked_until,
      a.servicos.map((l) => l.servico_id), a.servicos.map((l) => l.nome),
      a.servicos.map((l) => l.preco_centavos), a.servicos.map((l) => l.duracao_minutos),
    ],
  );
}

/** Marca (ou desmarca) o lembrete da semana como enviado nesses atendimentos. */
export async function markRemindersSent(ids: string[], sent: boolean) {
  await query("update agendamentos set lembrete_enviado_em = case when $2 then now() else null end where id = any($1::uuid[])", [ids, sent]);
}

export async function setAppointmentClient(id: string, clientId: string) {
  await query("update agendamentos set cliente_id = $2 where id = $1", [id, clientId]);
}

export async function setAppointmentNote(id: string, observacao: string) {
  await query("update agendamentos set observacao = $2 where id = $1", [id, observacao]);
}

/**
 * Atendimento ainda agendado da cliente (pelo WhatsApp) nesse horário: para tratar o mesmo pedido enviado duas vezes.
 * Só vale para o que foi criado nos últimos 10 minutos (toque duplo, rede que falhou): sem esse limite, quem soubesse o
 * WhatsApp, o horário e os serviços de outra pessoa receberia o link do agendamento dela.
 */
export async function findActiveBooking(whatsapp: string, startsAt: string, servicoIds: string[]) {
  const [row] = await query<{ id: string; token: string }>(
    `select a.id, a.token from agendamentos a join clientes c on c.id = a.cliente_id
      where c.whatsapp = $1 and a.starts_at = $2::timestamp and a.status = 'agendado'
        and a.criado_em > now() - interval '10 minutes'
        and (select array_agg(s.servico_id order by s.ordem) from agendamento_servicos s where s.agendamento_id = a.id) = $3::uuid[]
      limit 1`,
    [whatsapp, startsAt, servicoIds],
  );
  return row ?? null;
}

/** Agendamentos (todos os status) que começam em [from, to), com a cliente. */
export function listAppointments(from: string, to: string) {
  return query<Appointment>(`select ${APPOINTMENT_COLS} where a.starts_at >= $1 and a.starts_at < $2 order by a.starts_at`, [from, to]);
}

export interface NewAppointment {
  nome: string;
  whatsapp: string;
  /** Só grava se vier preenchido: nunca apaga o e-mail que a cliente já tinha. */
  email?: string | null;
  /** Regra de cliente fixa que gerou o atendimento. */
  recorrencia_id?: string | null;
  /** Sem ela, vale a cobrança padrão da cliente. */
  cobranca?: Billing | null;
  /** Serviços do atendimento, na ordem escolhida (1 ou mais). */
  servicos: ServiceLine[];
  recurso_id: string;
  starts_at: string;
  ends_at: string;
  blocked_until: string;
  observacao: string;
  origem: "site" | "painel";
}

/**
 * Cria cliente, o agendamento e os serviços dele num único comando SQL: se a constraint anti-conflito recusar,
 * nada é gravado. WhatsApp já cadastrado: pelo painel, o nome e o e-mail digitados valem; pelo site, o cadastro não
 * muda (só ganha o e-mail se ainda não tinha), porque qualquer pessoa pode digitar o WhatsApp de outra.
 */
export async function insertAppointment(a: NewAppointment) {
  const total = sumLines(a.servicos);
  const [row] = await query<{ id: string; token: string }>(
    `with c as (
       insert into clientes (nome, whatsapp, email) values ($1, $2, $17)
       on conflict (whatsapp) do update set
         nome = case when $11 = 'painel' then excluded.nome else clientes.nome end,
         email = case when $11 = 'painel' then coalesce(excluded.email, clientes.email) else coalesce(clientes.email, excluded.email) end
       returning id, cobranca_padrao
     ), ag as (
       insert into agendamentos (cliente_id, servico_id, starts_at, ends_at, blocked_until,
                                 servico_nome, preco_centavos, duracao_minutos, observacao, origem, recurso_id, recorrencia_id, cobranca)
       select c.id, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $18, coalesce($19, c.cobranca_padrao) from c
       returning id, token
     ), linhas as (
       insert into agendamento_servicos (agendamento_id, servico_id, nome, preco_centavos, duracao_minutos, ordem)
       select ag.id, l.servico_id, l.nome, l.preco_centavos, l.duracao_minutos, l.ordem - 1
         from ag, unnest($13::uuid[], $14::text[], $15::int[], $16::int[])
                  with ordinality as l(servico_id, nome, preco_centavos, duracao_minutos, ordem)
     )
     select id, token from ag`,
    [
      a.nome, a.whatsapp, a.servicos[0].servico_id, a.starts_at, a.ends_at, a.blocked_until,
      joinNames(a.servicos), total.preco_centavos, total.duracao_minutos, a.observacao, a.origem, a.recurso_id,
      a.servicos.map((l) => l.servico_id), a.servicos.map((l) => l.nome),
      a.servicos.map((l) => l.preco_centavos), a.servicos.map((l) => l.duracao_minutos), a.email || null,
      a.recorrencia_id ?? null, a.cobranca ?? null,
    ],
  );
  return row;
}

/** O que a página do agendamento (link da cliente) mostra. Nada de telefone nem e-mail. */
export interface PublicAppointment {
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus;
  servico_nome: string;
  preco_centavos: number;
  duracao_minutos: number;
  cliente_nome: string;
  servicos: string[];
}

/** Agendamento pelo token do link (uuid aleatório). null se não existir. */
export async function getAppointmentByToken(token: string): Promise<PublicAppointment | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) return null;
  const [row] = await query<PublicAppointment>(
    `select ${DT("a.starts_at")} as starts_at, ${DT("a.ends_at")} as ends_at, a.status, a.servico_nome, a.preco_centavos,
            a.duracao_minutos, c.nome as cliente_nome,
            array(select s.nome from agendamento_servicos s where s.agendamento_id = a.id order by s.ordem) as servicos
       from agendamentos a join clientes c on c.id = a.cliente_id
      where a.token = $1`,
    [token],
  );
  return row ? { ...row, servicos: row.servicos.length ? row.servicos : [row.servico_nome] } : null;
}

/**
 * O intervalo entre clientes diminuiu: os atendimentos de hoje em diante passam a ocupar só o fim +
 * o intervalo novo. Só encurta (nunca alonga), então não cria conflito. Devolve quantos mudaram.
 */
export async function shrinkFutureBuffers(intervaloMin: number, today: string) {
  const rows = await query<{ id: string }>(
    `update agendamentos set blocked_until = ends_at + make_interval(mins => $1)
      where status in ('agendado', 'concluido') and starts_at >= $2::date
        and blocked_until > ends_at + make_interval(mins => $1)
      returning id`,
    [intervaloMin, today],
  );
  return rows.length;
}

export async function setAppointmentStatus(id: string, status: AppointmentStatus) {
  await query("update agendamentos set status = $2 where id = $1", [id, status]);
}

/* ---------- clientes fixas ---------- */

/** Cria ou atualiza a cliente pelo WhatsApp (o nome é atualizado; o e-mail só se vier). */
export async function upsertClient(c: { nome: string; whatsapp: string; email?: string | null }) {
  const [row] = await query<{ id: string; cobranca_padrao: Billing }>(
    `insert into clientes (nome, whatsapp, email) values ($1, $2, $3)
     on conflict (whatsapp) do update set nome = excluded.nome, email = coalesce(excluded.email, clientes.email)
     returning id, cobranca_padrao`,
    [c.nome, c.whatsapp, c.email || null],
  );
  return row;
}

export async function createRecurrence(r: {
  cliente_id: string;
  recurso_id: string;
  servicos: ServiceLine[];
  preco_centavos: number;
  frequencia: string;
  dia_semana: number;
  horario: string;
  inicio: string;
  ate: string;
  observacao: string;
  cobranca: Billing;
}) {
  const total = sumLines(r.servicos);
  const [row] = await query<{ id: string }>(
    `insert into recorrencias (cliente_id, recurso_id, servicos, servico_nome, preco_centavos, duracao_minutos,
                               frequencia, dia_semana, horario, inicio, ate, observacao, cobranca)
     values ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`,
    [
      r.cliente_id, r.recurso_id, JSON.stringify(r.servicos), joinNames(r.servicos), r.preco_centavos, total.duracao_minutos,
      r.frequencia, r.dia_semana, r.horario, r.inicio, r.ate, r.observacao, r.cobranca,
    ],
  );
  return row.id;
}

const RECURRENCE_COLS = `r.id, r.cliente_id, r.servico_nome, r.preco_centavos, r.duracao_minutos, r.frequencia, r.dia_semana,
       ${HM("r.horario")} as horario, to_char(r.inicio, 'YYYY-MM-DD') as inicio, to_char(r.ate, 'YYYY-MM-DD') as ate, r.ativa,
       (select count(*) from agendamentos a where a.recorrencia_id = r.id and a.status = 'agendado' and a.starts_at >= $2::timestamp)::int as proximos`;

/** Clientes fixas: quem tem (ou já teve) uma recorrência cadastrada. */
export async function listFixedClientIds() {
  const rows = await query<{ cliente_id: string }>("select distinct cliente_id from recorrencias");
  return new Set(rows.map((r) => r.cliente_id));
}

/** Regras ativas da cliente. `now` = "YYYY-MM-DDTHH:MI". */
export function listRecurrences(clienteId: string, now: string) {
  return query<Recurrence>(`select ${RECURRENCE_COLS} from recorrencias r where r.cliente_id = $1 and r.ativa order by r.criado_em`, [
    clienteId,
    now,
  ]);
}

export async function getRecurrence(id: string, now: string) {
  const [row] = await query<Recurrence>(`select ${RECURRENCE_COLS} from recorrencias r where r.id = $1`, [id, now]);
  return row ?? null;
}

export async function updateRecurrence(id: string, r: { ativa?: boolean; dia_semana?: number; horario?: string }) {
  await query(
    `update recorrencias set
       ativa = coalesce($2, ativa),
       encerrada_em = case when $2 = false then now() else encerrada_em end,
       dia_semana = coalesce($3, dia_semana),
       horario = coalesce($4::time, horario)
     where id = $1`,
    [id, r.ativa ?? null, r.dia_semana ?? null, r.horario ?? null],
  );
}

/** A regra completa (para estender ou encurtar): serviços da época, agenda, cobrança e os dados da cliente. */
export interface RecurrenceRule {
  id: string;
  cliente_id: string;
  recurso_id: string;
  servicos: ServiceLine[];
  servico_nome: string;
  duracao_minutos: number;
  preco_centavos: number;
  frequencia: Recurrence["frequencia"];
  dia_semana: number;
  horario: string;
  inicio: string;
  ate: string;
  observacao: string;
  cobranca: Billing;
  ativa: boolean;
  nome: string;
  whatsapp: string;
  email: string | null;
}

export async function getRecurrenceRule(id: string) {
  const [row] = await query<RecurrenceRule>(
    `select r.id, r.cliente_id, r.recurso_id, r.servicos, r.servico_nome, r.duracao_minutos, r.preco_centavos, r.frequencia, r.dia_semana,
            ${HM("r.horario")} as horario, to_char(r.inicio, 'YYYY-MM-DD') as inicio, to_char(r.ate, 'YYYY-MM-DD') as ate,
            r.observacao, r.cobranca, r.ativa, c.nome, c.whatsapp, c.email
       from recorrencias r join clientes c on c.id = r.cliente_id where r.id = $1`,
    [id],
  );
  return row ?? null;
}

/** Todos os atendimentos da regra (qualquer status), em ordem: dia, horário e situação. */
export function listSeriesAll(recorrenciaId: string) {
  return query<{ id: string; data: string; horario: string; status: Appointment["status"] }>(
    `select a.id, to_char(a.starts_at, 'YYYY-MM-DD') as data, ${HM("a.starts_at")} as horario, a.status
       from agendamentos a where a.recorrencia_id = $1 order by a.starts_at`,
    [recorrenciaId],
  );
}

export async function setRecurrenceUntil(id: string, ate: string) {
  await query("update recorrencias set ate = $2::date where id = $1", [id, ate]);
}

/** Atendimentos ainda agendados de uma regra, a partir de um instante, em ordem. */
export function listSeriesUpcoming(recorrenciaId: string, from: string) {
  return query<Appointment>(
    `select ${APPOINTMENT_COLS} where a.recorrencia_id = $1 and a.status = 'agendado' and a.starts_at >= $2::timestamp order by a.starts_at`,
    [recorrenciaId, from],
  );
}

export async function cancelAppointments(ids: string[]) {
  await query("update agendamentos set status = 'cancelado' where id = any($1::uuid[])", [ids]);
}

/* ---------- financeiro ---------- */

/**
 * Marca (ou desmarca) o pagamento de um atendimento AVULSO. A condição está no próprio comando: pacote,
 * cancelado ou falta não recebem pagamento, e marcar de novo não troca a data. Devolve se mudou algo.
 */
export async function setAppointmentPaid(id: string, paid: boolean) {
  const rows = await query<{ id: string }>(
    `update agendamentos set pago_em = case when $2 then coalesce(pago_em, now()) else null end
      where id = $1 and cobranca = 'avulso' and (not $2 or status in ('agendado', 'concluido'))
      returning id`,
    [id, paid],
  );
  return rows.length > 0;
}

/**
 * Troca a cobrança de UM atendimento. Não deixa se ele já está num fechamento, nem passar para pacote o
 * que já foi pago individualmente (o banco também recusa: um valor nunca é contado duas vezes).
 */
export async function setAppointmentBilling(id: string, cobranca: Billing) {
  const rows = await query<{ id: string }>(
    `update agendamentos set cobranca = $2
      where id = $1 and fechamento_id is null and ($2 = 'avulso' or pago_em is null)
      returning id`,
    [id, cobranca],
  );
  return rows.length > 0;
}

export function listFechamentos(clienteId: string) {
  return query<Fechamento>(
    `select id, titulo, ${DT("pago_em")} as pago_em, ${DT("criado_em")} as criado_em
       from fechamentos where cliente_id = $1 order by criado_em desc`,
    [clienteId],
  );
}

/**
 * Cria o fechamento e liga os atendimentos a ele, num comando só. Cada atendimento só entra se ainda for
 * de pacote e estiver solto (dois cliques ao mesmo tempo não fecham a mesma coisa duas vezes). Se algum
 * não puder entrar, o fechamento é desfeito por inteiro. Devolve o id, ou null.
 */
export async function createFechamento(clienteId: string, titulo: string, ids: string[]) {
  const [row] = await query<{ id: string; n: number }>(
    `with f as (
       insert into fechamentos (cliente_id, titulo) values ($1, $2) returning id
     ), u as (
       update agendamentos set fechamento_id = (select id from f)
        where id = any($3::uuid[]) and cliente_id = $1 and cobranca = 'pacote' and fechamento_id is null
          and status in ('agendado', 'concluido')
        returning id
     )
     select (select id from f) as id, (select count(*) from u)::int as n`,
    [clienteId, titulo, ids],
  );
  if (row.n === ids.length) return row.id;
  await query("delete from fechamentos where id = $1", [row.id]); // os que entraram voltam a ficar soltos
  return null;
}

export async function setFechamentoPaid(id: string, paid: boolean) {
  await query("update fechamentos set pago_em = case when $2 then coalesce(pago_em, now()) else null end where id = $1", [id, paid]);
}

/** Desfaz um fechamento AINDA NÃO PAGO: os atendimentos voltam a ficar em aberto (nunca são apagados). */
export async function deleteFechamento(id: string) {
  const rows = await query<{ id: string }>("delete from fechamentos where id = $1 and pago_em is null returning id", [id]);
  return rows.length > 0;
}

/* ---------- clientes ---------- */

/**
 * Realizado = concluído, ou agendado cujo horário já terminou (ela nem sempre marca "concluído").
 * Falta e cancelado nunca contam. $1 é o "agora" no fuso do negócio.
 */
const REALIZADO = "(a.status = 'concluido' or (a.status = 'agendado' and a.ends_at <= $1::timestamp))";

const CLIENT_STATS = `c.id, c.nome, c.whatsapp, c.email,
       count(a.id) filter (where ${REALIZADO})::int as atendimentos,
       coalesce(sum(a.preco_centavos) filter (where ${REALIZADO}), 0)::int as total_centavos,
       ${DT(`max(a.starts_at) filter (where ${REALIZADO})`)} as ultimo,
       ${DT("min(a.starts_at) filter (where a.status = 'agendado' and a.starts_at >= $1::timestamp)")} as proximo`;

/** Todas as clientes com os números delas, em ordem alfabética. `now` = "YYYY-MM-DDTHH:MI" no fuso do negócio. */
export function listClients(now: string) {
  return query<ClientSummary>(
    `select ${CLIENT_STATS}
       from clientes c left join agendamentos a on a.cliente_id = c.id
      group by c.id
      order by lower(c.nome), c.whatsapp`,
    [now],
  );
}

export async function getClient(id: string, now: string): Promise<ClientDetail | null> {
  const [row] = await query<ClientDetail>(
    `select ${CLIENT_STATS}, c.observacoes, c.cobranca_padrao, to_char(c.criado_em, 'YYYY-MM-DD') as criado_em,
            count(a.id) filter (where a.status = 'faltou')::int as faltas,
            (select x.nome from (
               select coalesce(s.nome, a2.servico_nome) as nome, a2.starts_at
                 from agendamentos a2 left join agendamento_servicos s on s.agendamento_id = a2.id
                where a2.cliente_id = c.id and a2.status <> 'cancelado'
             ) x group by x.nome order by count(*) desc, max(x.starts_at) desc limit 1) as servico_mais_usado
       from clientes c left join agendamentos a on a.cliente_id = c.id
      where c.id = $2
      group by c.id`,
    [now, id],
  );
  return row ?? null;
}

/** Histórico da cliente, do mais recente para o mais antigo. */
export function listClientAppointments(clientId: string) {
  return query<Appointment>(`select ${APPOINTMENT_COLS} where a.cliente_id = $1 order by a.starts_at desc`, [clientId]);
}

export interface ClientInput {
  nome: string;
  whatsapp: string;
  email: string | null;
  observacoes: string;
  cobranca_padrao: Billing;
}

/** Edita os dados. O WhatsApp é único: se já for de outra cliente, nada muda. */
export async function updateClient(id: string, c: ClientInput) {
  const [dono] = await query<{ id: string }>("select id from clientes where whatsapp = $1 and id <> $2", [c.whatsapp, id]);
  if (dono) return { ok: false as const, error: "whatsapp_em_uso" as const, outraId: dono.id };
  await query("update clientes set nome = $2, whatsapp = $3, email = $4, observacoes = $5, cobranca_padrao = $6 where id = $1", [
    id,
    c.nome,
    c.whatsapp,
    c.email,
    c.observacoes,
    c.cobranca_padrao,
  ]);
  return { ok: true as const };
}

/* ---------- dados pessoais (LGPD) ---------- */

/** Por quanto tempo o histórico de agendamentos fica guardado. A página /privacidade cita este prazo. */
export const RETENCAO_MESES = 12;

/**
 * Pedido de exclusão: apaga a cliente e TODOS os agendamentos dela (os serviços de cada atendimento
 * vão junto). Não dá para desfazer.
 */
export async function deleteClient(clientId: string) {
  await query("delete from agendamentos where cliente_id = $1", [clientId]);
  await query("delete from clientes where id = $1", [clientId]);
}

/** O mesmo, a partir de um agendamento dela (botão "Apagar dados" na agenda). */
export async function deleteClientData(appointmentId: string) {
  const [row] = await query<{ cliente_id: string }>("select cliente_id from agendamentos where id = $1", [appointmentId]);
  if (row) await deleteClient(row.cliente_id);
}

/**
 * Apaga agendamentos mais antigos que RETENCAO_MESES e os clientes que ficaram sem nenhum.
 * Roda quando o painel abre (é barato: usa o índice de starts_at). Clientes criados no último
 * dia ficam de fora, para não pegar um agendamento sendo criado ao mesmo tempo.
 */
export async function purgeOldData() {
  await query(`delete from agendamentos where starts_at < now() - make_interval(months => $1)`, [RETENCAO_MESES]);
  await query(
    `delete from clientes c
      where c.criado_em < now() - interval '1 day'
        and not exists (select 1 from agendamentos a where a.cliente_id = c.id)`,
  );
}

/* ---------- resumo do painel ---------- */

export interface Summary {
  hoje: number;
  semana: number;
  mes: number;
  /** soma de agendado + concluído no mês */
  faturamento_mes: number;
  /** só o que já foi concluído no mês */
  concluido_mes: number;
  /** por profissional (recurso), no mês */
  por_recurso: { nome: string; atendimentos: number; total: number }[];
}

/** Contagens e somas de hoje, da semana e do mês (só agendamentos ativos). Datas YYYY-MM-DD. */
export async function getSummary(p: { today: string; weekStart: string; monthStart: string; monthEnd: string }): Promise<Summary> {
  const active = "a.status in ('agendado', 'concluido')";
  const [[tot], porRecurso] = await Promise.all([
    query<{ hoje: number; semana: number; mes: number; faturamento_mes: number; concluido_mes: number }>(
      `select count(*) filter (where a.starts_at >= $1::date and a.starts_at < $1::date + 1)::int as hoje,
              count(*) filter (where a.starts_at >= $2::date and a.starts_at < $2::date + 7)::int as semana,
              count(*) filter (where a.starts_at >= $3::date and a.starts_at < $4::date)::int as mes,
              coalesce(sum(a.preco_centavos) filter (where a.starts_at >= $3::date and a.starts_at < $4::date), 0)::int as faturamento_mes,
              coalesce(sum(a.preco_centavos) filter (where a.starts_at >= $3::date and a.starts_at < $4::date and a.status = 'concluido'), 0)::int as concluido_mes
         from agendamentos a
        where ${active}`,
      [p.today, p.weekStart, p.monthStart, p.monthEnd],
    ),
    query<{ nome: string; atendimentos: number; total: number }>(
      `select r.nome, count(a.id)::int as atendimentos, coalesce(sum(a.preco_centavos), 0)::int as total
         from recursos r
         left join agendamentos a on a.recurso_id = r.id and ${active}
                                 and a.starts_at >= $1::date and a.starts_at < $2::date
        where r.ativo
        group by r.id, r.nome, r.ordem
        order by r.ordem, r.nome`,
      [p.monthStart, p.monthEnd],
    ),
  ]);
  return { ...tot, por_recurso: porRecurso };
}
