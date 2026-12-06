-- =====================================================================
-- Vários serviços no mesmo atendimento.
--
-- O atendimento continua sendo UMA linha em agendamentos (a constraint anti-conflito e o resumo do
-- painel seguem iguais). Os serviços dele ficam em agendamento_servicos, cada um com nome, preço e
-- duração DA ÉPOCA. Em agendamentos, servico_nome / preco_centavos / duracao_minutos passam a guardar
-- o TOTAL (nomes unidos com " + ", soma do preço, soma da duração) e servico_id aponta para o 1º serviço.
--
-- Só acrescenta: nenhum agendamento ou cliente é alterado ou apagado.
-- =====================================================================

create table if not exists agendamento_servicos (
  id               uuid primary key default gen_random_uuid(),
  agendamento_id   uuid not null references agendamentos(id) on delete cascade,
  -- se o serviço sair do catálogo, a linha continua (o histórico fica)
  servico_id       uuid references servicos(id) on delete set null,
  nome             text not null check (char_length(nome) >= 1),
  preco_centavos   integer not null check (preco_centavos >= 0),
  duracao_minutos  integer not null check (duracao_minutos > 0),
  ordem            smallint not null default 0,
  criado_em        timestamptz not null default now()
);
create index if not exists agendamento_servicos_agendamento_idx on agendamento_servicos (agendamento_id, ordem);
create index if not exists agendamento_servicos_servico_idx     on agendamento_servicos (servico_id);

-- Atendimentos que já existem viram atendimentos de 1 serviço, com os mesmos dados de sempre.
insert into agendamento_servicos (agendamento_id, servico_id, nome, preco_centavos, duracao_minutos, ordem)
select a.id, a.servico_id, a.servico_nome, a.preco_centavos, a.duracao_minutos, 0
  from agendamentos a
 where not exists (select 1 from agendamento_servicos s where s.agendamento_id = a.id);
