# Migrações

Cada mudança no banco depois da base (`db/schema.sql` + `db/seed.sql`) é um arquivo aqui:
`NNNN_nome-curto.sql`, numerado em sequência (`0001_...`, `0002_...`).

- Rodam sozinhas no build de **produção** da Vercel, antes do `next build` (`scripts/migrate.mjs`).
  Se uma falhar, o build falha e o site anterior continua no ar. Localmente: `npm run db:migrate`.
- Builds de **prévia** (PR) não migram: usam o mesmo banco da produção.
- Cada arquivo roda numa transação e fica registrado na tabela `migracoes`; nunca roda duas vezes.
- **Só acrescentar:** `create table if not exists`, `add column if not exists`, índices, constraints novas.
  Nada de `drop`, `truncate` ou `delete`. Mudança de padrão só vale se o dado ainda for o inicial.
- Nunca edite uma migração que já foi para a `main`: crie outra.
