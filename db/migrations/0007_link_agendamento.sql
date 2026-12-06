-- =====================================================================
-- Link do agendamento para a cliente: /agendamento/<token> mostra o dia, o horário, os serviços e o
-- endereço. O token é aleatório (uuid): não dá para adivinhar o de outra pessoa.
--
-- Só acrescenta: os atendimentos que já existem ganham um token novo.
-- =====================================================================

alter table agendamentos add column if not exists token uuid not null default gen_random_uuid();
create unique index if not exists agendamentos_token_idx on agendamentos (token);
