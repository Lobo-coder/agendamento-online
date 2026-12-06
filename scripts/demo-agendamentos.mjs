/**
 * Atendimentos de EXEMPLO, com nomes inventados, para o painel não aparecer vazio numa demonstração:
 * os últimos 7 dias (concluídos e pagos, um "faltou") e os próximos 10 (agendados).
 *
 *   npm run demo:agendamentos                    → banco local (.data/, o mesmo do npm run dev; pare o dev antes)
 *   npm run demo:agendamentos -- --confirmar     → banco do DATABASE_URL (Neon), só em site de DEMONSTRAÇÃO
 *
 * Rodar UMA VEZ só: se já houver exemplos no banco, o script para. Respeita horário de atendimento,
 * pausa, dias especiais, bloqueios e os atendimentos que já existem (o banco recusa sobreposição).
 * Nunca rode num site entregue: lá não pode haver dado de teste.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { migrate } from "../db/migrate.mjs";

/** Marca gravada na ficha de cada cliente de exemplo: é por ela que o script sabe que já rodou. */
const MARCA = "Cliente de exemplo (demonstração)";
const NOMES = [
  "Carla Mendonça", "Bruna Teixeira", "Patrícia Lacerda", "Juliana Rocha", "Fernanda Queiroz", "Marina Albuquerque",
  "Letícia Barros", "Camila Fontes", "Renata Siqueira", "Aline Cavalcanti", "Débora Nogueira", "Vanessa Prado",
];

const root = path.join(import.meta.dirname, "..");
const remoto = Boolean(process.env.DATABASE_URL);
if (remoto && !process.argv.includes("--confirmar")) {
  console.error("DATABASE_URL definida: isto grava no banco do site. Se for um site de DEMONSTRAÇÃO, rode de novo com --confirmar.");
  process.exit(1);
}

/** @type {{ rows: (sql: string, params?: unknown[]) => Promise<any[]>, fim: () => Promise<void> }} */
let db;
if (remoto) {
  const { Pool } = await import("@neondatabase/serverless");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  db = { rows: async (sql, p) => (await pool.query(sql, p)).rows, fim: () => pool.end() };
} else {
  const { PGlite } = await import("@electric-sql/pglite");
  const { btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist");
  mkdirSync(path.join(root, ".data"), { recursive: true });
  const pg = new PGlite(path.join(root, ".data", "pglite"), { extensions: { btree_gist } });
  await migrate({ exec: (sql) => pg.exec(sql), rows: async (sql, p) => (await pg.query(sql, p)).rows }, { dbDir: path.join(root, "db") });
  db = { rows: async (sql, p) => (await pg.query(sql, p)).rows, fim: () => pg.close() };
}

// Sorteio com semente fixa: o mesmo banco recebe sempre os mesmos exemplos.
let semente = 7;
const sorteio = () => ((semente = (semente * 16807) % 2147483647) - 1) / 2147483646;
const escolher = (lista) => lista[Math.floor(sorteio() * lista.length)];

const min = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hora = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const somarDias = (data, n) => new Date(Date.parse(`${data}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

async function criar() {
  if ((await db.rows("select 1 from clientes where observacoes = $1 limit 1", [MARCA])).length) {
    console.log("Os exemplos já foram criados neste banco. Nada a fazer (o script roda uma vez só).");
    return;
  }

  const [cfg] = await db.rows("select timezone, intervalo_minutos, passo_minutos from configuracoes where id = 1");
  const horarios = Object.fromEntries(
    (await db.rows("select dia_semana, atende, to_char(abre, 'HH24:MI') as abre, to_char(fecha, 'HH24:MI') as fecha, to_char(pausa_inicio, 'HH24:MI') as pi, to_char(pausa_fim, 'HH24:MI') as pf from horarios_funcionamento")).map((h) => [h.dia_semana, h]),
  );
  const servicos = await db.rows(
    `select s.id, s.nome, s.preco_centavos, s.duracao_minutos, array_agg(sr.recurso_id::text) as recursos
       from servicos s join servico_recursos sr on sr.servico_id = s.id join recursos r on r.id = sr.recurso_id and r.ativo
      where s.ativo group by s.id order by s.ordem`,
  );
  if (!servicos.length) throw new Error("Nenhum serviço ativo ligado a uma agenda: cadastre os serviços antes.");

  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: cfg.timezone }).format(new Date());
  const clientes = [];
  for (const [i, nome] of NOMES.entries()) {
    const whatsapp = `55119000000${String(i + 1).padStart(2, "0")}`; // números de mentira, mas válidos para o banco
    const [c] = await db.rows("insert into clientes (nome, whatsapp, observacoes) values ($1, $2, $3) on conflict (whatsapp) do nothing returning id", [nome, whatsapp, MARCA]);
    if (c) clientes.push(c.id);
  }

  let criados = 0;
  for (let d = -7; d <= 10; d++) {
    if (d === 0) continue; // hoje fica livre: dá para mostrar um agendamento ao vivo
    const data = somarDias(hoje, d);
    const especial = (await db.rows("select to_char(abre, 'HH24:MI') as abre, to_char(fecha, 'HH24:MI') as fecha from excecoes_dia where data = $1", [data]))[0];
    const h = horarios[new Date(`${data}T12:00:00Z`).getUTCDay()];
    if (!especial && !h?.atende) continue;
    const abre = min(especial?.abre ?? h.abre);
    const fecha = min(especial?.fecha ?? h.fecha);
    const pausa = !especial && h.pi ? [min(h.pi), min(h.pf)] : null;

    let cursor = abre + cfg.passo_minutos * Math.floor(sorteio() * 3);
    for (let n = 0; n < 3 && clientes.length; n++) {
      const linhas = [escolher(servicos)];
      // Segundo serviço às vezes, mas nunca um que já contém o primeiro (ex.: "Corte" + "Corte + barba").
      const contem = (x, y) => x.nome.toLowerCase().includes(y.nome.toLowerCase()) || y.nome.toLowerCase().includes(x.nome.toLowerCase());
      const extras = servicos.filter((s) => s.id !== linhas[0].id && !contem(s, linhas[0]) && s.recursos.some((r) => linhas[0].recursos.includes(r)));
      if (sorteio() < 0.25 && extras.length) linhas.push(escolher(extras));
      const itens = [...new Map(linhas.map((s) => [s.id, s])).values()];
      const dur = itens.reduce((t, s) => t + s.duracao_minutos, 0);
      if (pausa && cursor < pausa[1] && cursor + dur > pausa[0]) cursor = pausa[1];
      if (cursor + dur > fecha) break;
      const recurso = itens[0].recursos.find((r) => itens.every((s) => s.recursos.includes(r)));
      const inicio = `${data} ${hora(cursor)}`;
      const fim = `${data} ${hora(cursor + dur)}`;
      const bloqueado = await db.rows("select 1 from bloqueios where (recurso_id is null or recurso_id = $1) and inicio < $3::timestamp and fim > $2::timestamp", [recurso, inicio, fim]);
      if (recurso && !bloqueado.length) {
        const status = d < 0 ? (sorteio() < 0.12 ? "faltou" : "concluido") : "agendado";
        try {
          const [a] = await db.rows(
            `insert into agendamentos (cliente_id, servico_id, recurso_id, starts_at, ends_at, blocked_until, status, servico_nome, preco_centavos, duracao_minutos, origem, pago_em)
             values ($1, $2, $3, $4::timestamp, $5::timestamp, $5::timestamp + make_interval(mins => $6), $7, $8, $9, $10, $11, case when $7 = 'concluido' then $5::timestamp end)
             returning id`,
            [escolher(clientes), itens[0].id, recurso, inicio, fim, cfg.intervalo_minutos, status, itens.map((s) => s.nome).join(" + "), itens.reduce((t, s) => t + s.preco_centavos, 0), dur, sorteio() < 0.7 ? "site" : "painel"],
          );
          for (const [ordem, s] of itens.entries()) {
            await db.rows("insert into agendamento_servicos (agendamento_id, servico_id, nome, preco_centavos, duracao_minutos, ordem) values ($1, $2, $3, $4, $5, $6)", [a.id, s.id, s.nome, s.preco_centavos, s.duracao_minutos, ordem]);
          }
          criados++;
        } catch (e) {
          if (e?.code !== "23P01") throw e; // 23P01 = já havia atendimento nesse horário: pula
        }
      }
      cursor += dur + cfg.intervalo_minutos + cfg.passo_minutos * (1 + Math.floor(sorteio() * 3));
    }
  }
  console.log(`${criados} atendimentos de exemplo criados para ${clientes.length} clientes inventadas.`);
}

try {
  await criar();
} finally {
  await db.fim();
}
