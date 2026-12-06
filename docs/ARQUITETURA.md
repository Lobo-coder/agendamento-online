# Arquitetura

Como o site de agendamento funciona por dentro.

## Motor e vitrine

O site tem duas partes, e só uma muda de cliente para cliente.

| | O que é | Onde fica | Muda por cliente? |
|---|---|---|---|
| **Motor** | Agendamento, painel, banco, migrações, login, LGPD, testes | `src/lib/`, `src/app/admin/`, `src/app/agendar/`, `src/app/api/`, `src/components/`, `db/` | Não. Correção no motor vale para todos. |
| **Vitrine** | A cara do site: página inicial, cores, fontes, logo, fotos, elemento assinatura | `src/app/page.tsx`, `src/app/globals.css` (bloco "MARCA DO CLIENTE"), `src/app/layout.tsx`, `src/components/ui/brand.tsx`, `src/app/opengraph-image.tsx`, `src/app/icon.*`, `public/` | Sim, sempre única. |
| **Dados** | Nome, contato, endereço, serviços, horário, textos | `db/seed.sql`, `src/lib/site.ts` (domínio) | Sim. Depois de no ar, tudo se edita no painel (Ajustes). |

As páginas do motor (agendar, painel, privacidade) usam as mesmas variáveis de cor da vitrine
(`--primary`, `--bg`, `--ink`…), então ficam na cor do cliente sem mexer no código delas.

## Tecnologias

Next.js 16 (App Router, Server Actions) · React 19 · TypeScript · Tailwind CSS 4 · PostgreSQL (Neon em produção,
PGlite no computador) · Auth.js (Google) · Zod · Vitest · Vercel (hospedagem e Blob para fotos).

Next.js 16 tem mudanças grandes: antes de mexer, ler o guia em `node_modules/next/dist/docs/` (veja `AGENTS.md`).
O antigo `middleware.ts` agora é `src/proxy.ts`.

## Banco de dados

- **Base**: `db/schema.sql` (tabelas) + `db/seed.sql` (dados do cliente). Aplicados uma única vez, quando o banco
  está vazio (`db/migrate.mjs`).
- **Migrações**: `db/migrations/NNNN_nome.sql`, em ordem, cada uma numa transação, registradas na tabela `migracoes`.
  Só acrescentam (nada de `drop`, `truncate`, `delete`). Regras em `db/migrations/LEIA-ME.md`.
- **Sem conflito de horário**: uma *exclusion constraint* (`btree_gist`) recusa dois atendimentos sobrepostos no
  mesmo recurso (agenda), mesmo com dois cliques ao mesmo tempo. O erro `23P01` é esse caso.
- **Datas**: `starts_at`/`ends_at` são `timestamp` sem fuso, no horário local do negócio (`configuracoes.timezone`).
  `blocked_until` = fim + intervalo entre clientes. Valores sempre em centavos.
- **Histórico fiel**: o atendimento guarda nome, preço e duração dos serviços da época (`agendamento_servicos`);
  mudar o catálogo depois não altera o passado.

### Onde o banco roda

| Situação | Banco | Como |
|---|---|---|
| `npm run dev` sem `DATABASE_URL` | PGlite em `.data/pglite` | Base e migrações aplicadas sozinhas. `npm run demo:reset` apaga. |
| Testes | PGlite em memória | Base com `db/testes/seed.sql` (dados próprios dos testes) e todas as migrações. |
| Vercel (produção) | Neon | Migrações no build (`scripts/migrate.mjs`), antes do `next build`. Se falhar, o site anterior continua no ar. |
| Vercel (prévia de PR) | o mesmo Neon da produção | Não migra: um PR ainda não aprovado não pode mudar o banco de produção. |

## Login e segurança do painel

- Login com Google (Auth.js). Só entra e-mail verificado que esteja em `ADMIN_EMAILS`.
- Duas camadas: `src/proxy.ts` manda para o login quem não tem cookie de sessão (checagem rápida), e
  `requireAdmin()` (`src/lib/admin.ts`) confere o e-mail de verdade no layout do painel e em toda server action.
- **Modo demonstração** (`DEMO_LOGIN=true`, ou desenvolvimento sem `AUTH_GOOGLE_ID`): botão "Entrar (demonstração)"
  sem conta. Só para mostrar o painel antes de fechar. Nunca num site entregue.
- APIs públicas (`src/app/api/`) validam a entrada com Zod e têm limite de pedidos (`src/lib/rate-limit.ts`).
- Cabeçalhos de segurança e sem `X-Powered-By` (`next.config.ts`).

## LGPD

- Pede só nome e WhatsApp (e-mail e observação opcionais). Aviso em `/privacidade`, que descreve só o que o sistema
  faz de verdade: mudou o que é coletado, atualize o texto junto.
- Histórico apagado automaticamente depois de `RETENCAO_MESES` (`src/lib/data.ts`).
- A cliente pode pedir para apagar os dados; o painel apaga a ficha e os atendimentos.

## Backup

`.github/workflows/backup.yml`: todo domingo, `pg_dump` do Neon, criptografado (AES256, senha em
`BACKUP_PASSPHRASE`), guardado 90 dias nos Artifacts do GitHub. Confere se as tabelas principais estão no arquivo.
Não roda no repositório da base. Como restaurar: `docs/BACKUP.md`. Testar a restauração antes de entregar.

## Variáveis de ambiente

Lista e explicação em `.env.example`. Demonstração precisa só de `AUTH_SECRET` + `DEMO_LOGIN=true` (e
`DATABASE_URL` se for no ar); entrega precisa de `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`,
`AUTH_GOOGLE_SECRET`, `ADMIN_EMAILS` e `SITE_URL` (ou o domínio em `src/lib/site.ts`).

## Scripts

| Comando | Para quê |
|---|---|
| `npm test` · `npm run typecheck` · `npm run lint` | Antes de todo PR. |
| `npm run prints` | Prints de página inteira no celular (380 px) e desktop, em `prints/`. |
| `npm run demo:agendamentos` | Exemplos com nomes inventados, uma vez só, para demonstração. |
| `npm run db:migrate` | Aplica as migrações no banco do `.env.local`. |

## Testes

- `src/lib/*.test.ts`: regras puras (horários, mensagens, financeiro, formatos).
- `src/lib/*.integration.test.ts`: o motor contra um Postgres de verdade (PGlite), com relógio parado.
  Usam `db/testes/seed.sql`, então o `db/seed.sql` do cliente pode mudar à vontade.
- `db/*.test.ts`: schema e migrações (estes usam o seed real, para garantir que ele aplica limpo).
- `scripts/*.test.ts`: os próprios scripts.
