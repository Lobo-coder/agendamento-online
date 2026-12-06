/**
 * Financeiro num Postgres de verdade (PGlite com base e migrações), relógio parado em 03/11/2026 12:00:
 * pagamento avulso, troca de cobrança, fechamento (inclusive dois cliques ao mesmo tempo), pagar e
 * desfazer, e as constraints que impedem cobrar duas vezes.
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

const { closePackage, createBooking } = await import("./booking");
const { createFechamento, deleteClient, deleteFechamento, listClientAppointments, listFechamentos, setAppointmentBilling, setAppointmentPaid, setFechamentoPaid, updateClient } =
  await import("./data");

let svc: Record<string, string> = {};
let rec = "";
const ana = { nome: "Ana", whatsapp: "5583999998888", observacao: "" };
let cli = "";

async function passado(dia: string, preco = 6500, status = "agendado") {
  const { rows } = await pg.query<{ id: string }>(
    `insert into agendamentos (cliente_id, recurso_id, starts_at, ends_at, blocked_until, servico_nome, preco_centavos, duracao_minutos, status, cobranca)
     values ($1, $2, $3, $4, $4, 'Manicure e pedicure', $5, 90, $6, (select cobranca_padrao from clientes where id = $1)) returning id`,
    [cli, rec, `${dia} 09:00`, `${dia} 10:30`, preco, status],
  );
  return rows[0].id;
}
const ag = async (id: string) =>
  (await pg.query<{ cobranca: string; pago: boolean; fechamento_id: string | null }>(
    "select cobranca, pago_em is not null as pago, fechamento_id from agendamentos where id = $1",
    [id],
  )).rows[0];

beforeAll(async () => {
  vi.useFakeTimers({ now: new Date("2026-11-03T15:00:00Z"), toFake: ["Date"] });
  await migrate(
    { exec: (sql) => pg.exec(sql), rows: async (sql, params) => (await pg.query(sql, params)).rows as Record<string, unknown>[] },
    { dbDir: path.join(__dirname, "..", "..", "db"), seed: path.join(__dirname, "..", "..", "db", "testes", "seed.sql") },
  );
  svc = Object.fromEntries((await pg.query<{ id: string; nome: string }>("select id, nome from servicos")).rows.map((r) => [r.nome, r.id]));
  rec = (await pg.query<{ id: string }>("select id from recursos limit 1")).rows[0].id;
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(async () => {
  await pg.exec("delete from agendamentos; delete from fechamentos; delete from clientes;");
  cli = (await pg.query<{ id: string }>("insert into clientes (nome, whatsapp) values ('Ana', '5583999998888') returning id")).rows[0].id;
});

describe("avulso", () => {
  it("marca e desmarca o pagamento; marcar de novo não troca a data; falta não recebe", async () => {
    const a = await passado("2026-10-20");
    expect(await setAppointmentPaid(a, true)).toBe(true);
    const primeiro = (await pg.query<{ p: string }>("select pago_em::text as p from agendamentos where id = $1", [a])).rows[0].p;
    await setAppointmentPaid(a, true);
    expect((await pg.query<{ p: string }>("select pago_em::text as p from agendamentos where id = $1", [a])).rows[0].p).toBe(primeiro);
    expect(await setAppointmentPaid(a, false)).toBe(true);
    expect((await ag(a)).pago).toBe(false);
    const falta = await passado("2026-10-21", 6500, "faltou");
    expect(await setAppointmentPaid(falta, true)).toBe(false);
  });

  it("o banco recusa pagamento num atendimento de pacote", async () => {
    const a = await passado("2026-10-20");
    await setAppointmentBilling(a, "pacote");
    expect(await setAppointmentPaid(a, true)).toBe(false);
    await expect(pg.query("update agendamentos set pago_em = now() where id = $1", [a])).rejects.toMatchObject({ code: "23514" });
  });
});

describe("cobrança", () => {
  it("a cliente com padrão pacote: os próximos atendimentos (site) já nascem em pacote", async () => {
    await updateClient(cli, { nome: "Ana", whatsapp: "5583999998888", email: null, observacoes: "", cobranca_padrao: "pacote" });
    const r = await createBooking({ ...ana, servicoIds: [svc["Blindagem"]], date: "2026-11-04", time: "09:00" });
    if (!r.ok) throw new Error(r.error);
    expect((await ag(r.id)).cobranca).toBe("pacote");
  });

  it("não passa para pacote o que já foi pago, nem muda o que está num fechamento", async () => {
    const pago = await passado("2026-10-20");
    await setAppointmentPaid(pago, true);
    expect(await setAppointmentBilling(pago, "pacote")).toBe(false);
    const p = await passado("2026-10-21");
    await setAppointmentBilling(p, "pacote");
    await closePackage(cli);
    expect(await setAppointmentBilling(p, "avulso")).toBe(false);
  });
});

describe("fechamento", () => {
  beforeEach(async () => {
    await pg.query("update clientes set cobranca_padrao = 'pacote' where id = $1", [cli]);
  });

  it("fecha só os realizados e soltos; o futuro fica para o próximo", async () => {
    await passado("2026-10-06", 6500);
    await passado("2026-10-20", 7000);
    await passado("2026-10-21", 9999, "cancelado");
    const futuro = await passado("2026-11-10", 6500);
    expect(await closePackage(cli)).toEqual({ ok: true, titulo: "Fechamento - Outubro/2026", itens: 2 });
    expect((await ag(futuro)).fechamento_id).toBeNull();
    const [f] = await listFechamentos(cli);
    expect(f).toMatchObject({ titulo: "Fechamento - Outubro/2026", pago_em: null });
    expect(await closePackage(cli)).toEqual({ ok: false, error: "nada_para_fechar" });
  });

  it("dois cliques: o segundo não fecha nada e não sobra fechamento vazio", async () => {
    const a = await passado("2026-10-06");
    const b = await passado("2026-10-20");
    expect(await createFechamento(cli, "Fechamento - Outubro/2026", [a, b])).not.toBeNull();
    expect(await createFechamento(cli, "Fechamento - Outubro/2026", [a, b])).toBeNull();
    expect(await listFechamentos(cli)).toHaveLength(1);
  });

  it("se um dos atendimentos não puder entrar, nenhum entra", async () => {
    const a = await passado("2026-10-06");
    const b = await passado("2026-10-20");
    await pg.query("update agendamentos set cobranca = 'avulso' where id = $1", [b]);
    expect(await createFechamento(cli, "X", [a, b])).toBeNull();
    expect((await ag(a)).fechamento_id).toBeNull();
    expect(await listFechamentos(cli)).toHaveLength(0);
  });

  it("pagar, e só desfazer enquanto não pago; desfazer nunca apaga atendimentos", async () => {
    const a = await passado("2026-10-06");
    await closePackage(cli);
    const [f] = await listFechamentos(cli);
    await setFechamentoPaid(f.id, true);
    expect(await deleteFechamento(f.id)).toBe(false);
    const [comItem] = await listClientAppointments(cli);
    expect(comItem.fechamento_pago_em).not.toBeNull();
    await setFechamentoPaid(f.id, false);
    expect(await deleteFechamento(f.id)).toBe(true);
    expect(await ag(a)).toMatchObject({ fechamento_id: null, cobranca: "pacote" });
  });

  it("apagar a cliente (LGPD) leva os fechamentos dela", async () => {
    await passado("2026-10-06");
    await closePackage(cli);
    await deleteClient(cli);
    expect((await pg.query("select * from fechamentos")).rows).toHaveLength(0);
  });
});
