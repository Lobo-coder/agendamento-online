# Agendamento online para salões e estúdios

Sistema de agendamento online para negócios que atendem com horário marcado (unhas, sobrancelhas, estética,
barbearia, tatuagem, pilates…). O cliente agenda sozinho pelo site, e o negócio controla tudo num painel.

> **Projeto de portfólio.** O "Studio Exemplo" é um negócio fictício: serviços, preços, endereço e clientes
> da demonstração são inventados. Uma versão deste sistema já está em uso por estabelecimentos reais em
> João Pessoa – PB.

![Página inicial](docs/prints/inicio-desktop.png)

## O que ele faz

**Para quem agenda (sem precisar criar conta)**
- Escolhe um ou mais serviços, vê o preço e a duração na hora
- Vê só os horários realmente livres e marca em 3 passos
- Recebe um link próprio para consultar o agendamento

**Para o negócio (painel `/admin`)**
- Agenda por dia, semana e mês, com bloqueio de horários
- Cadastro de clientes com ficha e clientes fixos (agendamentos recorrentes)
- Financeiro: faturamento previsto e concluído no mês
- Lembretes de WhatsApp da semana prontos para enviar
- Galeria de fotos, serviços, horários e textos do site editáveis pelo painel

| Escolha de horário | Agendamento no celular |
|---|---|
| ![Horários](docs/prints/horarios-desktop.png) | <img src="docs/prints/agendar-celular.png" width="280" alt="Agendamento no celular"> |

| Painel | Agenda da semana |
|---|---|
| ![Painel](docs/prints/painel-desktop.png) | ![Agenda](docs/prints/agenda-desktop.png) |

## Tecnologias

Next.js 16 (App Router, Server Actions) · React 19 · TypeScript · Tailwind CSS 4 · PostgreSQL (Neon em produção,
PGlite local) · Auth.js (login Google) · Zod · Vitest · Vercel (hospedagem e Blob para fotos)

## Destaques técnicos

- **Sem horário duplicado, nem com dois cliques ao mesmo tempo**: uma *exclusion constraint* no PostgreSQL
  (`btree_gist`) recusa atendimentos sobrepostos na mesma agenda. Tem teste de concorrência para isso.
- **Histórico fiel**: cada atendimento guarda nome, preço e duração dos serviços da época; mudar o catálogo
  não altera o passado.
- **Migrações versionadas** aplicadas no build, só de acréscimo (nada de `drop`/`delete`).
- **Segurança**: login Google restrito a e-mails autorizados, checagem no servidor em toda ação do painel,
  validação com Zod e limite de pedidos nas APIs públicas.
- **LGPD**: pede só o necessário (nome e WhatsApp) e tem página de privacidade.
- **159 testes** (Vitest), incluindo testes de integração contra um PostgreSQL real em memória (PGlite).

Detalhes em [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).

## Rodar localmente (modo demonstração, sem configurar nada)

```bash
npm install
npm run dev
```

- Site: http://localhost:3000 · Agendar: http://localhost:3000/agendar
- Painel: http://localhost:3000/admin, botão **Entrar (demonstração)**
- `npm run demo:agendamentos` cria atendimentos de exemplo com nomes inventados (com o `dev` parado)
- `npm run demo:reset` volta ao estado inicial

Sem `DATABASE_URL`, o sistema usa um PostgreSQL local (PGlite) em `.data/`.

## Testes

```bash
npm test          # Vitest
npm run typecheck
npm run lint
```

## Desenvolvimento

Desenvolvido por **Lucas Liberato** ([GitHub](https://github.com/Lobo-coder)), com auxílio de IA (Claude)
no código, nos testes e na revisão.
