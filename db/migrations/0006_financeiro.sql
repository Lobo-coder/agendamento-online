-- =====================================================================
-- Financeiro: como cada atendimento é cobrado, pagamentos e fechamentos de pacote.
--
--  * clientes.cobranca_padrao   = sugestão para os próximos atendimentos dela ('avulso' | 'pacote').
--  * agendamentos.cobranca      = como ESTE atendimento é cobrado.
--  * agendamentos.pago_em       = pagamento de um atendimento avulso.
--  * fechamentos                = junta atendimentos de pacote para cobrar de uma vez (pago_em nulo = a receber).
--  * agendamentos.fechamento_id = a qual fechamento o atendimento pertence (no máximo um).
--
-- O status financeiro (pago, pendente, em fechamento, fechado, cancelado) NÃO é gravado: é calculado
-- destes campos, então nunca fica desatualizado.
--
-- Só acrescenta. Desfazer um fechamento nunca apaga atendimentos (on delete set null). Os fechamentos
-- vão junto com a cliente num pedido de exclusão (LGPD).
-- =====================================================================

create table if not exists fechamentos (
  id          uuid primary key default gen_random_uuid(),
  cliente_id  uuid not null references clientes(id) on delete cascade,
  titulo      text not null check (char_length(titulo) between 1 and 120),
  pago_em     timestamptz,
  criado_em   timestamptz not null default now()
);
create index if not exists fechamentos_cliente_idx on fechamentos (cliente_id, criado_em desc);

alter table clientes add column if not exists cobranca_padrao text not null default 'avulso'
  check (cobranca_padrao in ('avulso', 'pacote'));
alter table recorrencias add column if not exists cobranca text not null default 'avulso'
  check (cobranca in ('avulso', 'pacote'));
alter table agendamentos add column if not exists cobranca text not null default 'avulso'
  check (cobranca in ('avulso', 'pacote'));
alter table agendamentos add column if not exists pago_em timestamptz;
alter table agendamentos add column if not exists fechamento_id uuid references fechamentos(id) on delete set null;
create index if not exists agendamentos_fechamento_idx on agendamentos (fechamento_id);

-- Antes desta versão não havia controle de pagamento: o que já estava marcado como concluído conta como
-- pago. Só vale para o que existia agora (pago_em ainda vazio em todos).
update agendamentos set pago_em = ends_at
 where status = 'concluido' and pago_em is null
   and not exists (select 1 from agendamentos where pago_em is not null);

-- Um valor nunca é contado duas vezes: ou o atendimento é pago sozinho (avulso), ou junto com o
-- fechamento (pacote). Nunca os dois.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'agendamentos_fechamento_so_pacote') then
    alter table agendamentos add constraint agendamentos_fechamento_so_pacote check (fechamento_id is null or cobranca = 'pacote');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'agendamentos_pago_so_avulso') then
    alter table agendamentos add constraint agendamentos_pago_so_avulso check (pago_em is null or cobranca = 'avulso');
  end if;
end $$;
