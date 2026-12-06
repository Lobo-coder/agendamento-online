-- =====================================================================
-- Clientes fixas (agendamento recorrente).
--
-- A recorrência é uma REGRA (cliente, serviços, frequência, dia e horário). Os atendimentos são gerados
-- como linhas normais em agendamentos, cada uma apontando para a regra: agenda, anti-conflito, lembretes
-- e ficha da cliente funcionam sem nenhuma exceção.
--
-- Só acrescenta. Apagar a regra nunca apaga atendimentos (on delete set null). A regra é apagada junto
-- com a cliente (pedido de exclusão da LGPD), porque não faz sentido sem ela.
-- =====================================================================

create table if not exists recorrencias (
  id               uuid primary key default gen_random_uuid(),
  cliente_id       uuid not null references clientes(id) on delete cascade,
  recurso_id       uuid not null references recursos(id) on delete restrict,
  -- serviços DA ÉPOCA (servico_id, nome, preco_centavos, duracao_minutos), na ordem; e os totais
  servicos         jsonb not null,
  servico_nome     text not null,
  preco_centavos   integer not null check (preco_centavos >= 0),
  duracao_minutos  integer not null check (duracao_minutos > 0),
  frequencia       text not null check (frequencia in ('semanal', 'quinzenal', '3_semanas', '4_semanas', 'mensal')),
  dia_semana       smallint not null check (dia_semana between 0 and 6),
  horario          time not null,
  inicio           date not null,
  -- último dia (inclusive) até onde os horários foram gerados
  ate              date not null,
  observacao       text not null default '' check (char_length(observacao) <= 500),
  ativa            boolean not null default true,
  encerrada_em     timestamptz,
  criado_em        timestamptz not null default now(),
  check (ate >= inicio)
);
create index if not exists recorrencias_cliente_idx on recorrencias (cliente_id);

alter table agendamentos add column if not exists recorrencia_id uuid references recorrencias(id) on delete set null;
create index if not exists agendamentos_recorrencia_idx on agendamentos (recorrencia_id, starts_at);
