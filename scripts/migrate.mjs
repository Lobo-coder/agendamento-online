/**
 * Aplica as migrações no banco do Neon (veja db/migrate.mjs).
 *
 *   npm run db:migrate   → usa a DATABASE_URL do .env.local ou do ambiente
 *
 * Também roda no build da Vercel (npm run build), ANTES do next build: se uma migração falhar,
 * o build falha e a versão anterior do site continua no ar.
 * - Sem DATABASE_URL (build local, modo demonstração): não faz nada.
 * - Em build de prévia (VERCEL_ENV=preview): não faz nada, porque a prévia usa o mesmo banco da
 *   produção e um PR ainda não aprovado não pode mudar o banco de produção.
 */
import path from "node:path";
import { Pool } from "@neondatabase/serverless";
import { migrate } from "../db/migrate.mjs";

const url = process.env.DATABASE_URL;
const env = process.env.VERCEL_ENV;

if (!url) {
  console.log("[migrações] Sem DATABASE_URL: nada a aplicar.");
} else if (env && env !== "production") {
  console.log(`[migrações] Build de ${env}: o banco de produção não é alterado. As migrações rodam no deploy de produção.`);
} else {
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    const { base, aplicadas } = await migrate(
      {
        exec: (sql) => client.query(sql),
        rows: async (sql, params) => (await client.query(sql, params)).rows,
      },
      { dbDir: path.join(import.meta.dirname, "..", "db"), log: (m) => console.log(`[migrações] ${m}`) },
    );
    if (!base && aplicadas.length === 0) console.log("[migrações] Banco em dia.");
  } catch (e) {
    console.error(`[migrações] ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}
