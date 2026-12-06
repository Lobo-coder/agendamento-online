# Backup do banco

Todo domingo, às 04:00 (Brasília), o GitHub Actions copia o banco inteiro (clientes, agendamentos, financeiro,
ajustes, galeria), **criptografa com senha** e guarda por **90 dias** no próprio repositório (Actions > execução >
"Artifacts" > `backup-banco`). O repositório é privado, e o arquivo só abre com a senha.

Arquivo: `.github/workflows/backup.yml`. Se uma execução falhar, o GitHub avisa por e-mail quem é dona do repositório.

## Segredos (uma vez só)

Em **Settings > Secrets and variables > Actions > New repository secret**:

| Segredo | O que é |
|---|---|
| `DATABASE_URL_UNPOOLED` | A connection string **direta** do Neon (mesmo nome e mesmo valor da variável na Vercel, sem `-pooler` no endereço). Com a conexão "pooled", o backup pode falhar. |
| `BACKUP_PASSPHRASE` | Uma senha longa (mínimo 16 caracteres). **Guarde uma cópia fora do GitHub** (gerenciador de senhas): sem ela, nenhum backup abre. |

Nunca cole esses valores em arquivos, mensagens ou PRs.

## Rodar agora

**Actions > Backup semanal do banco > Run workflow.** Leva uns 2 minutos. Se terminar verde, o artefato está lá.

## Restaurar

Precisa do `gpg` e do PostgreSQL (`pg_restore`, versão 17 ou mais nova).

```bash
# 1. Baixe o arquivo backup-AAAA-MM-DD.dump.gpg (Artifacts da execução) e abra com a senha
gpg --output backup.dump --decrypt backup-AAAA-MM-DD.dump.gpg

# 2. Veja o que tem dentro (opcional)
pg_restore --list backup.dump | head

# 3. Restaure num banco VAZIO (crie um branch novo no Neon, ou um banco local para conferir)
pg_restore --dbname="$URL_DO_BANCO_NOVO" --no-owner --no-privileges backup.dump
```

Restaure sempre num banco novo e confira os dados antes de apontar o site para ele (troque `DATABASE_URL`
na Vercel). Não restaure por cima do banco de produção sem antes ter um backup dele.

## Teste de restauração

Um backup que nunca foi aberto não é backup. Depois do primeiro, faça os passos 1 a 3 num banco novo e confira se
`select count(*) from agendamentos` bate com o painel.
