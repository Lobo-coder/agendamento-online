-- =====================================================================
-- Dias especiais: horário diferente do padrão numa data (ex.: sábado até 14:00, véspera de feriado
-- até 20:00) ou atender num dia que normalmente é folga. Vale no lugar do horário da semana naquela
-- data, para o site e para o painel. Dia sem atendimento continua sendo um bloqueio de dia inteiro.
--
-- Só acrescenta.
-- =====================================================================

create table if not exists excecoes_dia (
  data       date primary key,
  abre       time not null,
  fecha      time not null,
  motivo     text not null default '' check (char_length(motivo) <= 120),
  criado_em  timestamptz not null default now(),
  check (fecha > abre)
);
