/**
 * Clientes fixas de ponta a ponta num Postgres de verdade (PGlite com base e migrações), com o relógio
 * parado numa segunda-feira (02/11/2026, 12:00). Horário do seed dos testes: terça a sábado, 09:00–18:00.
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

const { cancelSeriesFrom, changeRecurrenceUntil, createBooking, createRecurringBooking, endRecurrence, planRecurrenceUntil, rescheduleSeries } = await import("./booking");
const { deleteClient, listRecurrences } = await import("./data");

let svc: Record<string, string> = {};
const ana = { nome: "Ana Fixa", whatsapp: "5583999990000", observacao: "" };
const fixa = (o: Partial<Parameters<typeof createRecurringBooking>[0]> = {}) => ({
  ...ana,
  servicoIds: [svc["Manicure e pedicure"]],
  data: "2026-11-03", // terça
  horario: "14:00",
  frequencia: "semanal" as const,
  horizonte: "mes" as const,
  ...o,
});
const serie = async () =>
  (
    await pg.query<{ id: string; quando: string; status: string }>(
      "select id, to_char(starts_at, 'YYYY-MM-DD HH24:MI') as quando, status from agendamentos where recorrencia_id is not null order by starts_at",
    )
  ).rows;

beforeAll(async () => {
  vi.useFakeTimers({ now: new Date("2026-11-02T15:00:00Z"), toFake: ["Date"] });
  await migrate(
    { exec: (sql) => pg.exec(sql), rows: async (sql, params) => (await pg.query(sql, params)).rows as Record<string, unknown>[] },
    { dbDir: path.join(__dirname, "..", "..", "db"), seed: path.join(__dirname, "..", "..", "db", "testes", "seed.sql") },
  );
  svc = Object.fromEntries((await pg.query<{ id: string; nome: string }>("select id, nome from servicos")).rows.map((r) => [r.nome, r.id]));
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(async () => {
  await pg.exec("delete from agendamentos; delete from recorrencias; delete from bloqueios; delete from clientes;");
});

describe("criar cliente fixa", () => {
  it("toda terça até o fim do mês: 4 atendimentos comuns ligados à regra", async () => {
    expect(await createRecurringBooking(fixa())).toEqual({ status: "created", criados: 4, ignorados: [] });
    expect((await serie()).map((a) => a.quando)).toEqual(["2026-11-03 14:00", "2026-11-10 14:00", "2026-11-17 14:00", "2026-11-24 14:00"]);
    const linhas = (await pg.query<{ n: number }>("select count(*)::int as n from agendamento_servicos")).rows[0].n;
    expect(linhas).toBe(4);
    const cli = (await pg.query<{ id: string }>("select id from clientes")).rows[0].id;
    const [regra] = await listRecurrences(cli, "2026-11-02T12:00");
    expect(regra).toMatchObject({ frequencia: "semanal", dia_semana: 2, horario: "14:00", ate: "2026-11-30", proximos: 4, servico_nome: "Manicure e pedicure" });
  });

  it("com uma data ocupada não cria nada e diz o motivo; pulando, cria as outras", async () => {
    await pg.query("insert into bloqueios (inicio, fim, motivo) values ('2026-11-17 00:00', '2026-11-18 00:00', 'Feriado')");
    await createBooking({ ...ana, nome: "Bia", whatsapp: "5583988880000", servicoIds: [svc["Design de sobrancelhas"]], date: "2026-11-24", time: "14:30" });
    const r = await createRecurringBooking(fixa());
    expect(r).toEqual({
      status: "conflicts",
      total: 4,
      conflitos: [
        { data: "2026-11-17", motivo: "Bloqueado na agenda (Feriado)" },
        { data: "2026-11-24", motivo: "Já existe outro atendimento neste horário" },
      ],
    });
    expect(await serie()).toEqual([]);
    expect((await pg.query("select * from recorrencias")).rows).toHaveLength(0);

    const r2 = await createRecurringBooking(fixa(), true);
    expect(r2).toMatchObject({ status: "created", criados: 2 });
    expect((await serie()).map((a) => a.quando)).toEqual(["2026-11-03 14:00", "2026-11-10 14:00"]);
  });

  it("dia de folga ou fora do expediente: nenhuma data livre, nada é criado", async () => {
    expect(await createRecurringBooking(fixa({ data: "2026-11-09" }), true)).toEqual({ status: "error", error: "nenhuma_livre" }); // segunda
    expect(await createRecurringBooking(fixa({ horario: "17:00" }), true)).toEqual({ status: "error", error: "nenhuma_livre" }); // 90 min passa das 18:00
    expect((await pg.query("select * from recorrencias")).rows).toHaveLength(0);
  });

  it("mensal: mesma semana do mês por 3 meses", async () => {
    const r = await createRecurringBooking(fixa({ data: "2026-11-10", frequencia: "mensal", horizonte: "3m" }));
    expect(r).toMatchObject({ status: "created", criados: 4 });
    expect((await serie()).map((a) => a.quando.slice(0, 10))).toEqual(["2026-11-10", "2026-12-08", "2027-01-12", "2027-02-09"]);
  });
});

describe("este e os próximos", () => {
  it("remarca do 2º em diante pelo mesmo número de dias, no novo horário; o 1º fica", async () => {
    await createRecurringBooking(fixa());
    const [, segundo] = await serie();
    expect(await rescheduleSeries(segundo.id, "2026-11-11", "10:00")).toEqual({ status: "done", alterados: 3, mantidos: [] });
    expect((await serie()).map((a) => a.quando)).toEqual(["2026-11-03 14:00", "2026-11-11 10:00", "2026-11-18 10:00", "2026-11-25 10:00"]);
    const cli = (await pg.query<{ id: string }>("select id from clientes")).rows[0].id;
    expect((await listRecurrences(cli, "2026-11-02T12:00"))[0]).toMatchObject({ dia_semana: 3, horario: "10:00" });
  });

  it("andar uma hora não esbarra nos próprios atendimentos da série", async () => {
    await createRecurringBooking(fixa());
    const [primeiro] = await serie();
    expect(await rescheduleSeries(primeiro.id, "2026-11-03", "15:00")).toMatchObject({ status: "done", alterados: 4 });
  });

  it("com conflito, nada muda; pulando, as outras mudam e a ocupada fica onde estava", async () => {
    await createRecurringBooking(fixa());
    await createBooking({ ...ana, nome: "Bia", whatsapp: "5583988880000", servicoIds: [svc["Design de sobrancelhas"]], date: "2026-11-19", time: "10:30" });
    const [, segundo] = await serie();
    const r = await rescheduleSeries(segundo.id, "2026-11-12", "10:00");
    expect(r).toEqual({ status: "conflicts", conflitos: [{ data: "2026-11-17", novaData: "2026-11-19", motivo: "Já existe outro atendimento neste horário" }] });
    expect((await serie()).map((a) => a.quando)[1]).toBe("2026-11-10 14:00");
    const r2 = await rescheduleSeries(segundo.id, "2026-11-12", "10:00", true);
    expect(r2).toEqual({ status: "done", alterados: 2, mantidos: [{ data: "2026-11-17", motivo: "Já existe outro atendimento neste horário" }] });
    expect((await serie()).map((a) => a.quando)).toEqual(["2026-11-03 14:00", "2026-11-12 10:00", "2026-11-17 14:00", "2026-11-26 10:00"]);
  });

  it("cancelar este e os próximos preserva os anteriores e encerra a regra", async () => {
    await createRecurringBooking(fixa());
    const [, , terceiro] = await serie();
    expect(await cancelSeriesFrom(terceiro.id)).toBe(2);
    expect((await serie()).map((a) => a.status)).toEqual(["agendado", "agendado", "cancelado", "cancelado"]);
    expect((await pg.query<{ ativa: boolean }>("select ativa from recorrencias")).rows[0].ativa).toBe(false);
  });
});

describe("encerrar e LGPD", () => {
  it("encerrar pela ficha cancela só o que ainda vai acontecer", async () => {
    await createRecurringBooking(fixa());
    await pg.query("update agendamentos set status = 'concluido' where starts_at = '2026-11-03 14:00'");
    const regra = (await pg.query<{ id: string }>("select id from recorrencias")).rows[0].id;
    expect(await endRecurrence(regra)).toBe(3);
    expect((await serie()).map((a) => a.status)).toEqual(["concluido", "cancelado", "cancelado", "cancelado"]);
  });

  it("apagar a cliente apaga a regra e os atendimentos", async () => {
    await createRecurringBooking(fixa());
    const cli = (await pg.query<{ id: string }>("select id from clientes")).rows[0].id;
    await deleteClient(cli);
    expect((await pg.query("select * from recorrencias")).rows).toHaveLength(0);
    expect(await serie()).toEqual([]);
  });
});

describe("editar recorrência (mudar a duração)", () => {
  const regraId = async () => (await pg.query<{ id: string }>("select id from recorrencias")).rows[0].id;
  const ateDaRegra = async () => (await pg.query<{ ate: string }>("select to_char(ate, 'YYYY-MM-DD') as ate from recorrencias")).rows[0].ate;

  it("estende de 6 para 12 meses na MESMA regra, sem repetir datas", async () => {
    await createRecurringBooking(fixa({ horizonte: "6m" }));
    expect(await serie()).toHaveLength(26);
    const id = await regraId();
    const previa = await planRecurrenceUntil(id, "2027-11-03");
    expect(previa).toMatchObject({ status: "ok", plan: { ateAtual: "2027-05-03", adicionar: expect.any(Array), conflitos: [], cancelar: [] } });
    if (previa.status === "ok") expect(previa.plan.adicionar).toHaveLength(27);

    expect(await changeRecurrenceUntil(id, "2027-11-03")).toEqual({ status: "done", criados: 27, cancelados: 0, ignorados: [] });
    const rows = await serie();
    expect(rows).toHaveLength(53);
    expect(new Set(rows.map((r) => r.quando)).size).toBe(53); // nenhuma data repetida
    expect(rows[26].quando).toBe("2027-05-04 14:00"); // continua de onde parou
    expect(rows[52].quando).toBe("2027-11-02 14:00");
    expect((await pg.query("select * from recorrencias")).rows).toHaveLength(1); // a mesma regra
    expect(await ateDaRegra()).toBe("2027-11-03");
    expect((await pg.query<{ n: number }>("select count(*)::int as n from agendamento_servicos")).rows[0].n).toBe(53);
    // repetir o mesmo pedido não faz nada
    expect(await changeRecurrenceUntil(id, "2027-11-03")).toEqual({ status: "error", error: "sem_mudanca" });
    expect(await serie()).toHaveLength(53);
  });

  it("preserva o que já foi feito, cancelado ou remarcado, e não recria datas antigas", async () => {
    await createRecurringBooking(fixa({ horizonte: "6m" }));
    const rows = await serie();
    await pg.query("update agendamentos set status = 'concluido' where id = $1", [rows[0].id]);
    await pg.query("update agendamentos set status = 'cancelado' where id = $1", [rows[2].id]); // 17/11 cancelada à mão
    await pg.query("update agendamentos set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day', blocked_until = blocked_until + interval '1 day' where id = $1", [rows[3].id]); // 24/11 vai para quarta 25/11
    const id = await regraId();
    expect(await changeRecurrenceUntil(id, "2027-11-03")).toMatchObject({ status: "done", criados: 27 });
    const depois = await serie();
    expect(depois.slice(0, 26).map((r) => r.status)).toEqual(rows.map((_, i) => (i === 0 ? "concluido" : i === 2 ? "cancelado" : "agendado")));
    expect(depois.find((r) => r.quando === "2026-11-25 14:00")).toBeTruthy(); // continua remarcada
    expect(depois.filter((r) => r.quando === "2026-11-17 14:00")).toHaveLength(1); // a cancelada não voltou
  });

  it("com data que não cabe, não cria nada; pulando, cria as outras", async () => {
    await createRecurringBooking(fixa({ horizonte: "3m" }));
    const id = await regraId();
    const antes = (await serie()).length;
    await pg.query("insert into bloqueios (inicio, fim, motivo) values ('2027-02-09 00:00', '2027-02-10 00:00', 'Viagem')");
    const r = await changeRecurrenceUntil(id, "2027-03-03");
    expect(r).toEqual({ status: "conflicts", conflitos: [{ data: "2027-02-09", motivo: "Bloqueado na agenda (Viagem)" }] });
    expect(await serie()).toHaveLength(antes);
    expect(await ateDaRegra()).toBe("2027-02-03");
    const r2 = await changeRecurrenceUntil(id, "2027-03-03", true);
    expect(r2).toMatchObject({ status: "done", ignorados: [{ data: "2027-02-09" }] });
    expect((await serie()).some((a) => a.quando.startsWith("2027-02-09"))).toBe(false);
    expect(await ateDaRegra()).toBe("2027-03-03");
  });

  it("diminuir cancela só os futuros que passam do novo fim; o passado fica", async () => {
    await createRecurringBooking(fixa({ horizonte: "6m" }));
    const id = await regraId();
    await pg.query("update agendamentos set status = 'concluido' where starts_at < '2026-11-10'"); // 03/11 realizada
    const previa = await planRecurrenceUntil(id, "2026-12-31");
    expect(previa.status === "ok" && previa.plan.cancelar.length).toBe(17); // 05/01 a 27/04
    expect(await changeRecurrenceUntil(id, "2026-12-31")).toMatchObject({ status: "done", criados: 0, cancelados: 17 });
    const rows = await serie();
    expect(rows.filter((r) => r.status === "agendado")).toHaveLength(8); // 10/11 a 29/12
    expect(rows[0].status).toBe("concluido");
    expect(await ateDaRegra()).toBe("2026-12-31");
  });

  it("recusa data no passado, além de 24 meses e regra encerrada", async () => {
    await createRecurringBooking(fixa({ horizonte: "3m" }));
    const id = await regraId();
    expect(await planRecurrenceUntil(id, "2026-10-01")).toEqual({ status: "error", error: "no_passado" });
    expect(await planRecurrenceUntil(id, "2028-12-01")).toEqual({ status: "error", error: "muito_longe" });
    expect(await planRecurrenceUntil(id, "abc")).toEqual({ status: "error", error: "data_invalida" });
    await endRecurrence(id);
    expect(await planRecurrenceUntil(id, "2027-06-01")).toEqual({ status: "error", error: "encerrada" });
  });
});
