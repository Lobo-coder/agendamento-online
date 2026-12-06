/**
 * Pedidos repetidos e simultâneos num Postgres de verdade (PGlite com a base e as migrações): toque duplo,
 * dois envios ao mesmo tempo, duas clientes disputando o mesmo horário e datas que já passaram.
 * Relógio parado numa segunda-feira (02/11/2026, 12:00). Horário do seed dos testes: terça a sábado, 09:00–18:00.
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

const { createBooking } = await import("./booking");

let svc: Record<string, string> = {};
const TERCA = "2026-11-03";
const ana = { nome: "Ana Teste", whatsapp: "5583999998888", observacao: "" };
const bia = { nome: "Bia Teste", whatsapp: "5583988887777", observacao: "" };
const pedido = (o: Partial<Parameters<typeof createBooking>[0]> = {}) => ({
  ...ana,
  servicoIds: [svc["Blindagem"]],
  date: TERCA,
  time: "14:00",
  ...o,
});
const total = async () => (await pg.query<{ n: number }>("select count(*)::int as n from agendamentos")).rows[0].n;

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
  await pg.exec("delete from agendamentos; delete from bloqueios; delete from clientes; delete from excecoes_dia; update configuracoes set intervalo_minutos = 0;");
});

describe("pedido repetido da mesma cliente", () => {
  it("enviar de novo devolve o mesmo atendimento, sem criar outro nem dizer que o horário está ocupado", async () => {
    const a = await createBooking(pedido());
    const b = await createBooking(pedido());
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(b.id).toBe(a.id);
      expect(b.token).toBe(a.token);
    }
    expect(await total()).toBe(1);
  });

  it("três envios ao mesmo tempo (toque duplo) criam um só atendimento", async () => {
    const r = await Promise.all([createBooking(pedido()), createBooking(pedido()), createBooking(pedido())]);
    expect(r.every((x) => x.ok)).toBe(true);
    expect(new Set(r.map((x) => (x.ok ? x.id : ""))).size).toBe(1);
    expect(await total()).toBe(1);
  });

  it("depois de 10 minutos não é mais repetição: ninguém recebe o link do agendamento de outra pessoa", async () => {
    await createBooking(pedido());
    await pg.exec("update agendamentos set criado_em = now() - interval '11 minutes'");
    const r = await createBooking(pedido({ nome: "Outra Pessoa" }));
    expect(r).toEqual({ ok: false, error: "horario_indisponivel" });
    expect(await total()).toBe(1);
  });

  it("agendar pelo site com o WhatsApp de uma cliente já cadastrada não troca o nome nem o e-mail dela", async () => {
    await createBooking({ ...pedido(), email: "ana@exemplo.com" });
    await createBooking(pedido({ nome: "Nome Trocado", time: "16:00", email: "outro@exemplo.com" }));
    const c = (await pg.query<{ nome: string; email: string }>("select nome, email from clientes")).rows;
    expect(c).toEqual([{ nome: "Ana Teste", email: "ana@exemplo.com" }]);
  });

  it("pelo painel, a dona pode corrigir o nome e o e-mail da cliente", async () => {
    await createBooking(pedido());
    await createBooking(pedido({ nome: "Ana Corrigida", time: "16:00", email: "ana@exemplo.com" }), "painel");
    const c = (await pg.query<{ nome: string; email: string }>("select nome, email from clientes")).rows;
    expect(c).toEqual([{ nome: "Ana Corrigida", email: "ana@exemplo.com" }]);
  });

  it("os mesmos horário e cliente com outros serviços não é repetição: o horário está ocupado", async () => {
    await createBooking(pedido());
    const r = await createBooking(pedido({ servicoIds: [svc["Design de sobrancelhas"]] }));
    expect(r).toEqual({ ok: false, error: "horario_indisponivel" });
    expect(await total()).toBe(1);
  });
});

describe("duas clientes no mesmo horário", () => {
  it("pedidos simultâneos: só uma consegue, a outra recebe horário indisponível", async () => {
    const r = await Promise.all([createBooking(pedido()), createBooking(pedido({ ...bia }))]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.filter((x) => !x.ok)).toEqual([{ ok: false, error: "horario_indisponivel" }]);
    expect(await total()).toBe(1);
  });

  it("depois de ocupado, a segunda cliente também é recusada", async () => {
    await createBooking(pedido());
    expect(await createBooking(pedido({ ...bia }))).toEqual({ ok: false, error: "horario_indisponivel" });
  });
});

describe("datas e horários que não valem", () => {
  it("data que já passou é recusada", async () => {
    expect(await createBooking(pedido({ date: "2026-11-01" }))).toEqual({ ok: false, error: "data_invalida" });
    expect(await createBooking(pedido({ date: "2020-01-07" }))).toEqual({ ok: false, error: "data_invalida" });
    expect(await total()).toBe(0);
  });

  it("fora do expediente, na pausa de um dia fechado ou data impossível, nada é criado", async () => {
    expect(await createBooking(pedido({ time: "07:00" }))).toEqual({ ok: false, error: "horario_indisponivel" });
    expect(await createBooking(pedido({ time: "17:30" }))).toEqual({ ok: false, error: "horario_indisponivel" }); // 60 min passa das 18:00
    expect(await createBooking(pedido({ date: "2026-11-09" }))).toEqual({ ok: false, error: "horario_indisponivel" }); // segunda: folga
    expect(await createBooking(pedido({ date: "2026-02-30" }))).toEqual({ ok: false, error: "data_invalida" });
    expect(await total()).toBe(0);
  });
});
