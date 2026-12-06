-- =====================================================================
-- Lembretes da semana: uma mensagem de WhatsApp por cliente com todos os horários dela na semana,
-- e a marca de "enviado" em cada atendimento.
--
-- Só acrescenta colunas: nenhum agendamento ou configuração existente muda.
-- O texto padrão não traz regra de multa nem promessa: a profissional escreve as dela em Ajustes.
-- =====================================================================

-- Quando a profissional marcou o lembrete semanal deste atendimento como enviado (nulo = ainda não).
alter table agendamentos add column if not exists lembrete_enviado_em timestamptz;

-- Texto do lembrete semanal. [AGENDAMENTOS] vira a lista dos horários da cliente; [LOCAL], o endereço.
alter table configuracoes add column if not exists msg_semana text not null default 'Olá, [NOME]! Tudo bem? Seguem os seus horários desta semana:

[AGENDAMENTOS]

Local: [LOCAL]

Qualquer imprevisto, é só me avisar por aqui. Até lá!'
  check (char_length(msg_semana) <= 800);
