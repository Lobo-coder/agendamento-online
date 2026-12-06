/**
 * Migrações num Postgres de verdade (PGlite): base em banco vazio, ordem, idempotência,
 * rollback em caso de erro e as migrações reais do projeto aplicando limpo sobre a base.
 */
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { describe, expect, it } from "vitest";
import { listMigrations, migrate } from "./migrate.mjs";

const conn = (db: PGlite) => ({
  exec: (sql: string) => db.exec(sql),
  rows: async (sql: string, params?: unknown[]) => (await db.query(sql, params)).rows as Record<string, unknown>[],
});

/** Pasta temporária com a base real (schema + seed) e as migrações passadas. */
async function dbDir(migrations: Record<string, string>) {
  const dir = await mkdtemp(path.join(tmpdir(), "migracoes-"));
  for (const f of ["schema.sql", "seed.sql"]) await copyFile(path.join(__dirname, f), path.join(dir, f));
  await mkdir(path.join(dir, "migrations"));
  for (const [name, sql] of Object.entries(migrations)) await writeFile(path.join(dir, "migrations", name), sql);
  return dir;
}

const versoes = async (db: PGlite) => (await db.query<{ versao: string }>("select versao from migracoes order by versao")).rows.map((r) => r.versao);

describe("migrate", () => {
  it("banco vazio: aplica a base e depois as migrações em ordem", async () => {
    const dir = await dbDir({
      "0002_segunda.sql": "alter table clientes add column if not exists apelido text;",
      "0001_primeira.sql": "create table if not exists teste_a (id int);",
      "leia-me.txt": "ignorado",
      "1_sem_zeros.sql": "ignorado: nome fora do padrão NNNN_",
    });
    const db = new PGlite({ extensions: { btree_gist } });
    const r = await migrate(conn(db), { dbDir: dir });
    expect(r).toEqual({ base: true, aplicadas: ["0001_primeira", "0002_segunda"] });
    expect(await versoes(db)).toEqual(["0001_primeira", "0002_segunda"]);
    expect((await db.query("select * from servicos")).rows.length).toBeGreaterThan(0);
    await expect(db.query("select apelido from clientes")).resolves.toBeDefined();
  });

  it("rodar de novo não aplica nada nem refaz a base", async () => {
    const dir = await dbDir({ "0001_primeira.sql": "create table teste_b (id int);" });
    const db = new PGlite({ extensions: { btree_gist } });
    await migrate(conn(db), { dbDir: dir });
    await db.query("update configuracoes set nome_negocio = 'Personalizado'");
    expect(await migrate(conn(db), { dbDir: dir })).toEqual({ base: false, aplicadas: [] });
    expect((await db.query<{ nome_negocio: string }>("select nome_negocio from configuracoes")).rows[0].nome_negocio).toBe("Personalizado");
  });

  it("migração com erro é desfeita por inteiro e as seguintes não rodam", async () => {
    const dir = await dbDir({
      "0001_ok.sql": "create table teste_ok (id int);",
      "0002_quebrada.sql": "create table teste_parcial (id int); select coluna_que_nao_existe from clientes;",
      "0003_depois.sql": "create table teste_depois (id int);",
    });
    const db = new PGlite({ extensions: { btree_gist } });
    await expect(migrate(conn(db), { dbDir: dir })).rejects.toThrow(/0002_quebrada/);
    expect(await versoes(db)).toEqual(["0001_ok"]);
    const existe = async (t: string) => (await db.query<{ t: string | null }>("select to_regclass($1) as t", [t])).rows[0].t;
    expect(await existe("teste_ok")).not.toBeNull();
    expect(await existe("teste_parcial")).toBeNull();
    expect(await existe("teste_depois")).toBeNull();
  });

  it("banco que já existia antes das migrações (como o de produção) recebe só as migrações", async () => {
    const dir = await dbDir({ "0001_primeira.sql": "create table teste_c (id int);" });
    const db = new PGlite({ extensions: { btree_gist } });
    await db.exec(await readFile(path.join(dir, "schema.sql"), "utf8"));
    expect(await migrate(conn(db), { dbDir: dir })).toEqual({ base: false, aplicadas: ["0001_primeira"] });
  });

  it("0001: atendimento que já existia vira atendimento de 1 serviço; apagar serviço mantém a linha", async () => {
    const real = path.join(__dirname);
    const db = new PGlite({ extensions: { btree_gist } });
    for (const f of ["schema.sql", "seed.sql"]) await db.exec(await readFile(path.join(real, f), "utf8"));
    const svc = (await db.query<{ id: string }>("insert into servicos (nome, preco_centavos, duracao_minutos) values ('Antigo', 3000, 45) returning id")).rows[0].id;
    const rec = (await db.query<{ id: string }>("select id from recursos limit 1")).rows[0].id;
    const cli = (await db.query<{ id: string }>("insert into clientes (nome, whatsapp) values ('Bia', '5583988887777') returning id")).rows[0].id;
    await db.query(
      `insert into agendamentos (cliente_id, servico_id, recurso_id, starts_at, ends_at, blocked_until, servico_nome, preco_centavos, duracao_minutos)
       values ($1, $2, $3, '2026-11-03 09:00', '2026-11-03 09:45', '2026-11-03 09:45', 'Antigo', 3000, 45)`,
      [cli, svc, rec],
    );

    await migrate(conn(db), { dbDir: real });
    const linhas = await db.query("select servico_id, nome, preco_centavos, duracao_minutos, ordem from agendamento_servicos");
    expect(linhas.rows).toEqual([{ servico_id: svc, nome: "Antigo", preco_centavos: 3000, duracao_minutos: 45, ordem: 0 }]);

    await db.query("delete from servicos where id = $1", [svc]);
    expect((await db.query("select servico_id, nome from agendamento_servicos")).rows).toEqual([{ servico_id: null, nome: "Antigo" }]);
    await db.query("delete from agendamentos");
    expect((await db.query("select * from agendamento_servicos")).rows).toHaveLength(0);
  });

  it("as migrações do projeto aplicam limpo sobre a base", async () => {
    const real = path.join(__dirname);
    const db = new PGlite({ extensions: { btree_gist } });
    const r = await migrate(conn(db), { dbDir: real });
    expect(r.aplicadas).toEqual((await listMigrations(real)).map((m) => m.versao));
  });
});
