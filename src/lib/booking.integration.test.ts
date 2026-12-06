/**
 * Vários serviços no mesmo atendimento, de ponta a ponta: booking.ts + data.ts num Postgres de verdade
 * (PGlite com a base e as migrações do projeto), com o relógio parado numa segunda-feira.
 * Horário do seed dos testes (db/testes/seed.sql): terça a sábado, 09:00–18:00.
 */
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate } from "../../db/migrate.mjs";

const pg = new PGlite({ extensions: { btree_gist } });

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({
  query: async (text: string, params: unknown[] = []) => (await pg.query(text, params)).rows,
  isConflictError: (e: unknown) => (e as { code?: string })?.code === "23P01",
}));

const { changeAppointmentClient, changeAppointmentServices, createBooking, getAvailableDates, getAvailableSlots, getSlotsForAppointment, getSlotsForManual, rescheduleAppointment } =
  await import("./booking");
const { deleteService, getAppointmentByToken, markRemindersSent, saveDayException, shrinkFutureBuffers } = await import("./data");

let svc: Record<string, string> = {};
const ids = (...nomes: string[]) => nomes.map((n) => svc[n]);
const TERCA = "2026-11-03";
const cliente = { nome: "Ana Teste", whatsapp: "5583999998888", observacao: "" };

beforeAll(async () => {
  // Segunda, 02/11/2026, 12:00 em São Paulo (UTC-3).
  vi.useFakeTimers({ now: new Date("2026-11-02T15:00:00Z"), toFake: ["Date"] });
  await migrate(
    { exec: (sql) => pg.exec(sql), rows: async (sql, params) => (await pg.query(sql, params)).rows as Record<string, unknown>[] },
    { dbDir: path.join(__dirname, "..", "..", "db"), seed: path.join(__dirname, "..", "..", "db", "testes", "seed.sql") },
  );
  const rows = (await pg.query<{ id: string; nome: string }>("select id, nome from servicos")).rows;
  svc = Object.fromEntries(rows.map((r) => [r.nome, r.id]));
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(async () => {
  await pg.exec("delete from agendamentos; delete from bloqueios; delete from clientes; delete from excecoes_dia; update configuracoes set intervalo_minutos = 0;");
});

describe("vários serviços", () => {
  it("a grade de horários usa a duração somada", async () => {
    const um = await getAvailableSlots(TERCA, ids("Design de sobrancelhas")); // 30 min
    const dois = await getAvailableSlots(TERCA, ids("Manicure e pedicure", "Design de sobrancelhas")); // 90 + 30
    expect(um.slots?.at(-1)).toBe("17:30");
    expect(dois.slots?.at(-1)).toBe("16:00");
  });

  it("cria um atendimento com o total e uma linha por serviço, na ordem escolhida", async () => {
    const r = await createBooking({ ...cliente, servicoIds: ids("Design de sobrancelhas", "Manicure e pedicure"), date: TERCA, time: "09:00" });
    expect(r.ok).toBe(true);
    const [a] = (
      await pg.query<{ servico_nome: string; preco_centavos: number; duracao_minutos: number; fim: string }>(
        "select servico_nome, preco_centavos, duracao_minutos, to_char(ends_at, 'HH24:MI') as fim from agendamentos",
      )
    ).rows;
    expect(a).toEqual({ servico_nome: "Design de sobrancelhas + Manicure e pedicure", preco_centavos: 4000 + 6500, duracao_minutos: 120, fim: "11:00" });
    const linhas = (await pg.query<{ nome: string; ordem: number }>("select nome, ordem from agendamento_servicos order by ordem")).rows;
    expect(linhas).toEqual([
      { nome: "Design de sobrancelhas", ordem: 0 },
      { nome: "Manicure e pedicure", ordem: 1 },
    ]);
  });

  it("o atendimento longo ocupa o período inteiro, e o fim encosta no próximo", async () => {
    await createBooking({ ...cliente, servicoIds: ids("Manicure e pedicure", "Design de sobrancelhas"), date: TERCA, time: "09:00" });
    const r = await getAvailableSlots(TERCA, ids("Design de sobrancelhas"));
    const slots = r.slots ?? [];
    expect(slots).not.toContain("10:30");
    expect(slots[0]).toBe("11:00");
  });

  it("recusa horário que só caberia com um serviço a menos", async () => {
    const r = await createBooking({ ...cliente, servicoIds: ids("Manicure e pedicure", "Design de sobrancelhas"), date: TERCA, time: "16:30" });
    expect(r).toEqual({ ok: false, error: "horario_indisponivel" });
  });

  it("serviço inexistente ou desativado invalida o pedido inteiro", async () => {
    const fantasma = "00000000-0000-4000-8000-000000000000";
    expect(await getAvailableSlots(TERCA, [svc["Blindagem"], fantasma])).toEqual({ error: "servico_invalido" });
    await pg.query("update servicos set ativo = false where id = $1", [svc["Blindagem"]]);
    const r = await createBooking({ ...cliente, servicoIds: ids("Blindagem"), date: TERCA, time: "09:00" });
    expect(r).toEqual({ ok: false, error: "servico_invalido" });
    await pg.query("update servicos set ativo = true where id = $1", [svc["Blindagem"]]);
  });

  it("serviço usado só como 2º serviço de um atendimento é desativado, não apagado", async () => {
    await createBooking({ ...cliente, servicoIds: ids("Manicure e pedicure", "Remoção de gel"), date: TERCA, time: "09:00" });
    expect(await deleteService(svc["Remoção de gel"])).toBe("desativado");
    await pg.query("update servicos set ativo = true where id = $1", [svc["Remoção de gel"]]);
  });
});

describe("horários livres para o painel", () => {
  it("o horário já ocupado (e o que passaria dele) não é oferecido; o que encosta no fim, sim", async () => {
    // Manicure e pedicure: 90 min, terça 09:00 até 10:30.
    expect((await createBooking({ ...cliente, servicoIds: ids("Manicure e pedicure"), date: TERCA, time: "09:00" }, "painel")).ok).toBe(true);
    const r = await getSlotsForManual(TERCA, ids("Manicure e pedicure"));
    if ("error" in r) throw new Error(r.error);
    expect(r.slots).not.toContain("09:00");
    expect(r.slots).not.toContain("10:00"); // começaria dentro do atendimento das 09:00
    expect(r.slots).toContain("10:30");
    // o que o painel oferece é exatamente o que ele aceita (outra cliente no horário ocupado é recusada)
    expect((await createBooking({ ...cliente, nome: "Bia Teste", whatsapp: "5583988887777", servicoIds: ids("Manicure e pedicure"), date: TERCA, time: "09:00" }, "painel")).ok).toBe(false);
    expect((await createBooking({ ...cliente, servicoIds: ids("Manicure e pedicure"), date: TERCA, time: "10:30" }, "painel")).ok).toBe(true);
  });

  it("o horário longo não é oferecido onde não cabe antes do fim do expediente", async () => {
    const curto = await getSlotsForManual(TERCA, ids("Reposição de unha")); // 30 min
    const longo = await getSlotsForManual(TERCA, ids("Alongamento molde F1")); // 150 min
    if ("error" in curto || "error" in longo) throw new Error("erro");
    expect(curto.slots).toContain("17:30");
    expect(longo.slots).not.toContain("17:30");
    expect(longo.slots).toContain("15:30");
  });

  it("dia de folga, data inválida e serviço inexistente", async () => {
    expect(await getSlotsForManual("2026-11-09", ids("Blindagem"))).toEqual({ slots: [] }); // segunda: não atende
    expect(await getSlotsForManual("2026-13-40", ids("Blindagem"))).toEqual({ error: "data_invalida" });
    expect(await getSlotsForManual(TERCA, ["00000000-0000-0000-0000-000000000000"])).toEqual({ error: "servico_invalido" });
  });
});

describe("dias com vaga", () => {
  it("só dias em que ela atende, a partir de hoje (segunda é folga)", async () => {
    const r = await getAvailableDates("2026-11", ids("Manicure e pedicure"));
    const dates = r.dates ?? [];
    expect(dates[0]).toBe(TERCA);
    expect(dates).not.toContain("2026-11-02"); // hoje, segunda
    expect(dates).not.toContain("2026-11-08"); // domingo
    expect(dates).toContain("2026-11-07"); // sábado
  });

  it("dia todo bloqueado ou cheio não aparece", async () => {
    await pg.query("insert into bloqueios (inicio, fim, motivo) values ('2026-11-04 09:00', '2026-11-04 18:00', 'Folga')");
    // Quinta: livre só das 17:00 às 18:00 — cabe 30 min, não cabe 2h.
    await pg.query("insert into bloqueios (inicio, fim, motivo) values ('2026-11-05 09:00', '2026-11-05 17:00', 'Curso')");
    const curto = await getAvailableDates("2026-11", ids("Design de sobrancelhas"));
    const longo = await getAvailableDates("2026-11", ids("Manicure e pedicure", "Design de sobrancelhas"));
    expect(curto.dates).not.toContain("2026-11-04");
    expect(curto.dates).toContain("2026-11-05");
    expect(longo.dates).not.toContain("2026-11-05");
  });

  it("respeita a janela de agendamento (45 dias)", async () => {
    const r = await getAvailableDates("2027-01", ids("Design de sobrancelhas"));
    expect(r).toEqual({ dates: [] });
  });
});

describe("dias especiais", () => {
  it("abre uma segunda (folga) só naquela data", async () => {
    await saveDayException({ data: "2026-11-09", abre: "10:00", fecha: "16:00", motivo: "Encaixe" });
    const r = await getAvailableDates("2026-11", ids("Design de sobrancelhas"));
    expect(r.dates).toContain("2026-11-09");
    expect(r.dates).not.toContain("2026-11-16"); // a segunda seguinte continua folga
    const s = await getAvailableSlots("2026-11-09", ids("Design de sobrancelhas"));
    expect([s.slots?.[0], s.slots?.at(-1)]).toEqual(["10:00", "15:30"]);
  });

  it("encurta um sábado: só cabe o que termina até o novo fechamento", async () => {
    await saveDayException({ data: "2026-11-07", abre: "09:00", fecha: "14:00", motivo: "" });
    const s = await getAvailableSlots("2026-11-07", ids("Manicure e pedicure")); // 90 min
    expect(s.slots?.at(-1)).toBe("12:30");
    const r = await createBooking({ ...cliente, servicoIds: ids("Manicure e pedicure"), date: "2026-11-07", time: "15:00" });
    expect(r).toEqual({ ok: false, error: "horario_indisponivel" });
  });

  it("salvar de novo a mesma data substitui o horário", async () => {
    await saveDayException({ data: "2026-11-07", abre: "09:00", fecha: "14:00", motivo: "" });
    await saveDayException({ data: "2026-11-07", abre: "09:00", fecha: "12:00", motivo: "" });
    expect((await getAvailableSlots("2026-11-07", ids("Manicure e pedicure"))).slots?.at(-1)).toBe("10:30");
  });
});

describe("intervalo entre clientes", () => {
  it("ao diminuir, os atendimentos de hoje em diante deixam de segurar o tempo a mais", async () => {
    await pg.query("update configuracoes set intervalo_minutos = 15");
    await createBooking({ ...cliente, servicoIds: ids("Design de sobrancelhas"), date: TERCA, time: "09:00" });
    // atendimento antigo (ontem), que não deve mudar
    const [{ id: cli }] = (await pg.query<{ id: string }>("select id from clientes limit 1")).rows;
    const [{ id: rec }] = (await pg.query<{ id: string }>("select id from recursos limit 1")).rows;
    await pg.query(
      `insert into agendamentos (cliente_id, recurso_id, starts_at, ends_at, blocked_until, servico_nome, preco_centavos, duracao_minutos, status)
       values ($1, $2, '2026-11-01 09:00', '2026-11-01 09:30', '2026-11-01 09:45', 'Antigo', 4000, 30, 'concluido')`,
      [cli, rec],
    );
    expect((await getAvailableSlots(TERCA, ids("Design de sobrancelhas"))).slots?.[0]).toBe("09:45");

    await pg.query("update configuracoes set intervalo_minutos = 0");
    expect(await shrinkFutureBuffers(0, "2026-11-02")).toBe(1);
    expect((await getAvailableSlots(TERCA, ids("Design de sobrancelhas"))).slots?.[0]).toBe("09:30");
    const antigo = await pg.query<{ fim: string }>("select to_char(blocked_until, 'HH24:MI') as fim from agendamentos where servico_nome = 'Antigo'");
    expect(antigo.rows[0].fim).toBe("09:45");
  });
});

describe("editar atendimento (painel)", () => {
  const agendar = async (servicos: string[], time: string, date = TERCA, quem = cliente) => {
    const r = await createBooking({ ...quem, servicoIds: ids(...servicos), date, time });
    if (!r.ok) throw new Error(r.error);
    return r.id;
  };
  const linha = async (id: string) =>
    (
      await pg.query<{ inicio: string; fim: string; servico_nome: string; preco_centavos: number; duracao_minutos: number }>(
        `select to_char(starts_at, 'YYYY-MM-DD HH24:MI') as inicio, to_char(ends_at, 'HH24:MI') as fim,
                servico_nome, preco_centavos, duracao_minutos from agendamentos where id = $1`,
        [id],
      )
    ).rows[0];

  it("horários para remarcar não contam o próprio atendimento", async () => {
    const id = await agendar(["Manicure e pedicure"], "09:00"); // 09:00–10:30
    const slots = await getSlotsForAppointment(id, TERCA);
    expect(slots).toContain("09:00");
    expect(slots).toContain("09:30");
    expect(slots.at(-1)).toBe("16:30");
  });

  it("remarca, mas recusa em cima de outro atendimento ou de um bloqueio", async () => {
    const a = await agendar(["Manicure e pedicure"], "09:00");
    await agendar(["Design de sobrancelhas"], "14:00");
    expect(await rescheduleAppointment(a, TERCA, "13:30")).toEqual({ ok: false, error: "conflito" });
    await pg.query("insert into bloqueios (inicio, fim, motivo) values ('2026-11-04 12:00', '2026-11-04 13:00', 'Almoço')");
    expect(await rescheduleAppointment(a, "2026-11-04", "11:00")).toEqual({ ok: false, error: "bloqueado" });
    expect(await rescheduleAppointment(a, "2026-11-04", "13:00")).toEqual({ ok: true });
    expect(await linha(a)).toMatchObject({ inicio: "2026-11-04 13:00", fim: "14:30" });
  });

  it("encaixe fora do expediente é permitido pelo painel", async () => {
    const a = await agendar(["Design de sobrancelhas"], "09:00");
    expect(await rescheduleAppointment(a, TERCA, "18:30")).toEqual({ ok: true });
  });

  it("troca serviços mantendo o preço da época dos que já estavam", async () => {
    const a = await agendar(["Blindagem"], "09:00"); // R$ 70, 60 min
    await pg.query("update servicos set preco_centavos = 9900 where nome = 'Blindagem'"); // aumentou depois
    expect(await changeAppointmentServices(a, ids("Blindagem", "Design de sobrancelhas"), null)).toEqual({ ok: true });
    expect(await linha(a)).toMatchObject({ servico_nome: "Blindagem + Design de sobrancelhas", preco_centavos: 7000 + 4000, duracao_minutos: 90, fim: "10:30" });
    const linhas = (await pg.query<{ nome: string; preco_centavos: number }>("select nome, preco_centavos from agendamento_servicos where agendamento_id = $1 order by ordem", [a])).rows;
    expect(linhas).toEqual([
      { nome: "Blindagem", preco_centavos: 7000 },
      { nome: "Design de sobrancelhas", preco_centavos: 4000 },
    ]);
    await pg.query("update servicos set preco_centavos = 7000 where nome = 'Blindagem'");
  });

  it("valor ajustado substitui a soma; mais longo que o espaço livre é recusado sem mudar nada", async () => {
    const a = await agendar(["Design de sobrancelhas"], "09:00");
    await agendar(["Design de sobrancelhas"], "09:30");
    expect(await changeAppointmentServices(a, ids("Design de sobrancelhas"), 3500)).toEqual({ ok: true });
    expect((await linha(a)).preco_centavos).toBe(3500);
    expect(await changeAppointmentServices(a, ids("Design de sobrancelhas", "Blindagem"), null)).toEqual({ ok: false, error: "conflito" });
    expect(await linha(a)).toMatchObject({ servico_nome: "Design de sobrancelhas", preco_centavos: 3500, fim: "09:30" });
    const n = (await pg.query<{ n: number }>("select count(*)::int as n from agendamento_servicos where agendamento_id = $1", [a])).rows[0].n;
    expect(n).toBe(1);
  });

  it("passa o atendimento para outra cliente", async () => {
    const a = await agendar(["Design de sobrancelhas"], "09:00");
    await agendar(["Design de sobrancelhas"], "10:00", TERCA, { ...cliente, nome: "Bia", whatsapp: "5583977776666" });
    const bia = (await pg.query<{ id: string }>("select id from clientes where nome = 'Bia'")).rows[0].id;
    expect(await changeAppointmentClient(a, bia)).toEqual({ ok: true });
    const dona = (await pg.query<{ cliente_id: string }>("select cliente_id from agendamentos where id = $1", [a])).rows[0].cliente_id;
    expect(dona).toBe(bia);
    expect(await changeAppointmentClient(a, "00000000-0000-4000-8000-000000000000")).toEqual({ ok: false, error: "cliente_invalida" });
  });
});

describe("lembrete da semana", () => {
  const enviado = async (id: string) =>
    (await pg.query<{ e: boolean }>("select lembrete_enviado_em is not null as e from agendamentos where id = $1", [id])).rows[0].e;

  it("marca e desmarca; remarcar ou trocar serviços desfaz a marca (o texto enviado ficou velho)", async () => {
    const r = await createBooking({ ...cliente, servicoIds: ids("Blindagem"), date: TERCA, time: "09:00" });
    if (!r.ok) throw new Error(r.error);
    await markRemindersSent([r.id], true);
    expect(await enviado(r.id)).toBe(true);
    await markRemindersSent([r.id], false);
    expect(await enviado(r.id)).toBe(false);

    await markRemindersSent([r.id], true);
    await rescheduleAppointment(r.id, TERCA, "11:00");
    expect(await enviado(r.id)).toBe(false);

    await markRemindersSent([r.id], true);
    await changeAppointmentServices(r.id, ids("Blindagem", "Design de sobrancelhas"), null);
    expect(await enviado(r.id)).toBe(false);
  });
});

describe("link do agendamento", () => {
  it("cada agendamento ganha um token próprio, e a página mostra só o necessário", async () => {
    const a = await createBooking({ ...cliente, servicoIds: ids("Blindagem", "Design de sobrancelhas"), date: TERCA, time: "09:00" });
    const b = await createBooking({ ...cliente, servicoIds: ids("Blindagem"), date: TERCA, time: "11:00" });
    if (!a.ok || !b.ok) throw new Error("falhou");
    expect(a.token).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.token).not.toBe(b.token);
    const p = await getAppointmentByToken(a.token);
    expect(p).toEqual({
      starts_at: `${TERCA}T09:00`,
      ends_at: `${TERCA}T10:30`,
      status: "agendado",
      servico_nome: "Blindagem + Design de sobrancelhas",
      preco_centavos: 11000,
      duracao_minutos: 90,
      cliente_nome: "Ana Teste",
      servicos: ["Blindagem", "Design de sobrancelhas"],
    });
    expect(JSON.stringify(p)).not.toContain("5583");
  });

  it("token inexistente ou malformado não acha nada", async () => {
    expect(await getAppointmentByToken("00000000-0000-4000-8000-000000000000")).toBeNull();
    expect(await getAppointmentByToken("'; drop table agendamentos; --")).toBeNull();
  });
});
