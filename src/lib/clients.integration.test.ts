/**
 * Ficha da cliente num Postgres de verdade (PGlite com base e migrações), com o relógio parado:
 * números calculados (realizados, total, próximo, faltas, serviço mais usado), e-mail no agendamento,
 * edição com WhatsApp único e exclusão (LGPD).
 */
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate } from "../../db/migrate.mjs";

const pg = new PGlite({ extensions: { btree_gist } });

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({
  query: async (text: string, params: unknown[] = []) => (await pg.query(text, params)).rows,
  isConflictError: (e: unknown) => (e as { code?: string })?.code === "23P01",
}));

const { createBooking } = await import("./booking");
const { deleteClient, getClient, listClientAppointments, listClients, setAppointmentStatus, updateClient } = await import("./data");

/** "Agora": terça, 03/11/2026, 12:00 (horário de São Paulo). */
const AGORA = "2026-11-03T12:00";
let svc: Record<string, string> = {};
let rec = "";
const ana = { nome: "Ana Souza", whatsapp: "5583999998888", observacao: "" };

/** Atendimento direto no banco (o passado não passa pelo booking, que recusa datas antigas). */
async function atendimento(clienteId: string, inicio: string, fim: string, servico: string, preco: number, status = "agendado") {
  const { rows } = await pg.query<{ id: string }>(
    `insert into agendamentos (cliente_id, recurso_id, starts_at, ends_at, blocked_until, servico_nome, preco_centavos, duracao_minutos, status)
     values ($1, $2, $3, $4, $4, $5, $6, 60, $7) returning id`,
    [clienteId, rec, inicio, fim, servico, preco, status],
  );
  return rows[0].id;
}

beforeAll(async () => {
  vi.useFakeTimers({ now: new Date("2026-11-02T15:00:00Z"), toFake: ["Date"] });
  await migrate(
    { exec: (sql) => pg.exec(sql), rows: async (sql, params) => (await pg.query(sql, params)).rows as Record<string, unknown>[] },
    { dbDir: path.join(__dirname, "..", "..", "db"), seed: path.join(__dirname, "..", "..", "db", "testes", "seed.sql") },
  );
  svc = Object.fromEntries((await pg.query<{ id: string; nome: string }>("select id, nome from servicos")).rows.map((r) => [r.nome, r.id]));
  rec = (await pg.query<{ id: string }>("select id from recursos limit 1")).rows[0].id;
});

beforeEach(async () => {
  await pg.exec("delete from agendamentos; delete from clientes;");
});

describe("e-mail no agendamento", () => {
  it("grava o e-mail e não apaga quando a cliente volta sem informar", async () => {
    await createBooking({ ...ana, email: "ana@exemplo.com", servicoIds: [svc["Blindagem"]], date: "2026-11-03", time: "15:00" });
    await createBooking({ ...ana, email: null, servicoIds: [svc["Blindagem"]], date: "2026-11-04", time: "15:00" });
    const { rows } = await pg.query<{ email: string | null }>("select email from clientes");
    expect(rows).toEqual([{ email: "ana@exemplo.com" }]);
  });
});

describe("números da ficha", () => {
  it("conta só o realizado (concluído ou que já passou); falta e cancelado ficam de fora", async () => {
    const r = await createBooking({ ...ana, servicoIds: [svc["Manicure e pedicure"]], date: "2026-11-04", time: "10:00" });
    const id = (await pg.query<{ id: string }>("select id from clientes")).rows[0].id;
    await atendimento(id, "2026-10-20 10:00", "2026-10-20 11:00", "Blindagem", 7000, "concluido");
    await atendimento(id, "2026-10-27 10:00", "2026-10-27 11:00", "Blindagem", 7000); // passou, não marcou: conta
    await atendimento(id, "2026-10-28 10:00", "2026-10-28 11:00", "Banho de gel", 12000, "faltou");
    await atendimento(id, "2026-10-29 10:00", "2026-10-29 11:00", "Banho de gel", 12000, "cancelado");
    await atendimento(id, "2026-11-03 11:30", "2026-11-03 12:30", "Remoção de gel", 3000); // em andamento agora: ainda não conta
    expect(r.ok).toBe(true);

    const c = await getClient(id, AGORA);
    expect(c).toMatchObject({
      atendimentos: 2,
      total_centavos: 14000,
      ultimo: "2026-10-27T10:00",
      proximo: "2026-11-04T10:00",
      faltas: 1,
      servico_mais_usado: "Blindagem",
      observacoes: "",
      email: null,
    });
    const [resumo] = await listClients(AGORA);
    expect(resumo).toMatchObject({ nome: "Ana Souza", atendimentos: 2, total_centavos: 14000, proximo: "2026-11-04T10:00" });
  });

  it("serviço mais usado conta cada serviço de um atendimento com vários", async () => {
    await createBooking({ ...ana, servicoIds: [svc["Design de sobrancelhas"], svc["Manicure e pedicure"]], date: "2026-11-04", time: "09:00" });
    await createBooking({ ...ana, servicoIds: [svc["Design de sobrancelhas"]], date: "2026-11-05", time: "09:00" });
    const id = (await pg.query<{ id: string }>("select id from clientes")).rows[0].id;
    expect((await getClient(id, AGORA))?.servico_mais_usado).toBe("Design de sobrancelhas");
  });

  it("histórico do mais recente para o mais antigo, com o status de cada um", async () => {
    await createBooking({ ...ana, servicoIds: [svc["Blindagem"]], date: "2026-11-04", time: "09:00" });
    const id = (await pg.query<{ id: string }>("select id from clientes")).rows[0].id;
    const antigo = await atendimento(id, "2026-10-20 10:00", "2026-10-20 11:00", "Blindagem", 7000);
    await setAppointmentStatus(antigo, "concluido");
    const h = await listClientAppointments(id);
    expect(h.map((a) => [a.starts_at, a.status, a.cliente_id])).toEqual([
      ["2026-11-04T09:00", "agendado", id],
      ["2026-10-20T10:00", "concluido", id],
    ]);
  });

  it("cliente sem nenhum atendimento aparece zerada", async () => {
    await pg.query("insert into clientes (nome, whatsapp) values ('Bia', '5583988887777')");
    const [b] = await listClients(AGORA);
    expect(b).toMatchObject({ atendimentos: 0, total_centavos: 0, ultimo: null, proximo: null });
  });
});

describe("editar e apagar", () => {
  it("edita os dados, mas não deixa usar o WhatsApp de outra cliente", async () => {
    const [{ id: a }] = (await pg.query<{ id: string }>("insert into clientes (nome, whatsapp) values ('Ana', '5583999998888') returning id")).rows;
    const [{ id: b }] = (await pg.query<{ id: string }>("insert into clientes (nome, whatsapp) values ('Bia', '5583988887777') returning id")).rows;
    const dados = { nome: "Ana Souza", whatsapp: "5583999998888", email: "ana@exemplo.com", observacoes: "Alergia a acetona.", cobranca_padrao: "pacote" as const };
    expect(await updateClient(a, dados)).toEqual({ ok: true });
    expect(await getClient(a, AGORA)).toMatchObject(dados);
    expect(await updateClient(b, { ...dados, nome: "Bia" })).toEqual({ ok: false, error: "whatsapp_em_uso", outraId: a });
    expect((await getClient(b, AGORA))?.whatsapp).toBe("5583988887777");
  });

  it("apagar leva a cliente, os agendamentos e os serviços de cada um", async () => {
    await createBooking({ ...ana, servicoIds: [svc["Blindagem"], svc["Design de sobrancelhas"]], date: "2026-11-04", time: "09:00" });
    const id = (await pg.query<{ id: string }>("select id from clientes")).rows[0].id;
    await deleteClient(id);
    for (const t of ["clientes", "agendamentos", "agendamento_servicos"]) {
      expect((await pg.query(`select count(*)::int as n from ${t}`)).rows).toEqual([{ n: 0 }]);
    }
  });
});
