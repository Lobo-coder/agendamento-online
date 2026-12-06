/**
 * Migrações numeradas do banco.
 *
 * - Banco vazio: aplica a base (db/schema.sql + db/seed.sql) uma única vez. Os testes de integração passam
 *   `seed` com db/testes/seed.sql, para não dependerem dos dados de cada cliente.
 * - Depois, aplica em ordem cada db/migrations/NNNN_nome.sql que ainda não está na tabela `migracoes`.
 *   Cada migração roda numa transação: se der erro, nada dela fica no banco e as seguintes não rodam.
 * - Um advisory lock impede que dois processos apliquem a mesma migração ao mesmo tempo.
 *
 * Regra das migrações: só acrescentam (add column, create table, "if not exists"). Nada de drop,
 * truncate ou delete, e mudanças de padrão só valem se o dado ainda for o inicial.
 *
 * Arquivo em JavaScript puro para rodar tanto no build (scripts/migrate.mjs, Node sem TypeScript)
 * quanto no servidor do Next (src/lib/db.ts) e nos testes.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

// Os .sql entram no pacote da Vercel por outputFileTracingIncludes (next.config.ts). Os comentários
// turbopackIgnore evitam que o Turbopack, sem saber o caminho, inclua o projeto inteiro.
const LOCK_ID = 727274; // número fixo qualquer, só para o advisory lock
const FILE_RE = /^(\d{4})_[\w-]+\.sql$/;

/**
 * @typedef {object} Conn
 * @property {(sql: string) => Promise<unknown>} exec  vários comandos de uma vez, sem parâmetros
 * @property {(sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>} rows  uma consulta
 */

/** @param {string} dbDir */
export async function listMigrations(dbDir) {
  const dir = path.join(dbDir, "migrations");
  const files = (await readdir(/*turbopackIgnore: true*/ dir).catch(() => [])).filter((f) => FILE_RE.test(f)).sort();
  return Promise.all(files.map(async (f) => ({ versao: f.replace(/\.sql$/, ""), sql: await readFile(path.join(/*turbopackIgnore: true*/ dir, f), "utf8") })));
}

/**
 * @param {Conn} conn  uma conexão só (as transações precisam da mesma conexão)
 * @param {{ dbDir: string, seed?: string, log?: (msg: string) => void }} opts
 * @returns {Promise<{ base: boolean, aplicadas: string[] }>}
 */
export async function migrate(conn, { dbDir, seed = path.join(dbDir, "seed.sql"), log = () => {} }) {
  let base = false;
  const [{ t }] = await conn.rows("select to_regclass('public.configuracoes') as t");
  if (!t) {
    for (const f of [path.join(dbDir, "schema.sql"), seed]) await conn.exec(await readFile(/*turbopackIgnore: true*/ f, "utf8"));
    base = true;
    log("Banco vazio: schema e dados iniciais aplicados.");
  }

  await conn.exec(
    "create table if not exists migracoes (versao text primary key, aplicada_em timestamptz not null default now())",
  );

  /** @type {string[]} */
  const aplicadas = [];
  for (const m of await listMigrations(dbDir)) {
    await conn.exec("begin");
    try {
      await conn.rows("select pg_advisory_xact_lock($1)", [LOCK_ID]);
      const ja = await conn.rows("select 1 from migracoes where versao = $1", [m.versao]);
      if (ja.length === 0) {
        await conn.exec(m.sql);
        await conn.rows("insert into migracoes (versao) values ($1)", [m.versao]);
        aplicadas.push(m.versao);
        log(`Migração aplicada: ${m.versao}`);
      }
      await conn.exec("commit");
    } catch (e) {
      await conn.exec("rollback");
      throw new Error(`Falha na migração ${m.versao}: ${e instanceof Error ? e.message : e}`, { cause: e });
    }
  }
  return { base, aplicadas };
}
