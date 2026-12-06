-- =====================================================================
-- Studio Exemplo: dados de DEMONSTRAÇÃO. Negócio, endereço, preços e textos são inventados.
-- Nada aqui é de um cliente real.
--
-- Os testes usam os próprios dados (db/testes/seed.sql): este arquivo pode mudar à vontade.
--
-- Uma agenda só. Sem atendimentos de exemplo.
-- =====================================================================

update configuracoes set
  nome_negocio       = 'Studio Exemplo',
  slogan             = 'Agendamento online · Demonstração',
  hero_titulo        = 'Seu horário marcado, sem esperar resposta.',
  hero_subtitulo     = 'Escolha o serviço, veja o valor e a duração e marque um horário livre na agenda, a qualquer hora do dia.',
  sobre              = 'Estúdio de demonstração de um sistema de agendamento online. Os serviços, preços e horários são fictícios: fique à vontade para agendar e testar.',
  whatsapp           = '',
  instagram          = '',
  endereco           = 'Rua Exemplo, 100 – Centro, Cidade – UF',
  mapa_url           = '',
  aviso_agendamento  = 'Atendimento com horário marcado. Para remarcar, avise com antecedência pelo WhatsApp.',
  timezone           = 'America/Sao_Paulo',
  intervalo_minutos  = 0,
  passo_minutos      = 30,
  antecedencia_horas = 2,
  janela_dias        = 45,
  rotulo_recurso     = 'Profissional',
  msg_agendamento    = 'Olá! Acabei de agendar [SERVIÇO] para [DATA], às [HORÁRIO], pelo site. Meu nome é [NOME].',
  msg_lembrete       = 'Olá, [NOME]! Lembrete do seu horário: [SERVIÇO], [DATA] às [HORÁRIO]. Até lá!'
where id = 1;

-- Terça a sábado, 09:00 às 18:00.
update horarios_funcionamento set atende = true, abre = '09:00', fecha = '18:00', pausa_inicio = null, pausa_fim = null where dia_semana between 2 and 6;
update horarios_funcionamento set atende = false where dia_semana in (0, 1);

insert into recursos (nome, ordem)
select * from (values
  ('Profissional', 1)
) as v(nome, ordem)
where not exists (select 1 from recursos);

insert into servicos (nome, descricao, preco_centavos, duracao_minutos, ordem)
select * from (values
  ('Manicure e pedicure',              'Cutilagem, lixamento e esmaltação nas mãos e nos pés.', 6500,  90,  1),
  ('Manicure ou pedicure',             'Cutilagem, lixamento e esmaltação nas mãos ou nos pés.', 3700,  45,  2),
  ('Só esmaltação tradicional',        'Troca de esmalte, sem cutilagem.', 3000,  30,  3),
  ('Blindagem',                        'Camada de gel sobre a unha natural para deixá-la mais resistente.', 7000,  60,  4),
  ('Banho de gel',                     'Gel sobre a unha natural, com acabamento brilhante e duradouro.', 12000, 90,  5),
  ('Alongamento molde F1',             'Alongamento em gel com molde F1, formato à escolha.', 15000, 150, 6),
  ('Remoção de gel',                   'Retirada segura do gel, sem agredir a unha natural.', 3000,  30,  7),
  ('Reposição de unha',                'Reposição de uma unha alongada que quebrou.', 1200,  30,  8),
  ('Plástica dos pés (sessão)',        'Esfoliação, lixamento dos calcanhares e hidratação.', 6000,  60,  9),
  ('Design de sobrancelhas',           'Desenho e limpeza das sobrancelhas na pinça.', 4000,  30, 10),
  ('Design de sobrancelhas com henna', 'Design com aplicação de henna para preencher falhas.', 5500,  45, 11),
  ('Dermaplaning facial',              'Esfoliação física do rosto que remove células mortas e penugem.', 9500,  60, 12)
) as v(nome, descricao, preco_centavos, duracao_minutos, ordem)
where not exists (select 1 from servicos);

insert into servico_recursos (servico_id, recurso_id)
select s.id, r.id from servicos s cross join recursos r
on conflict do nothing;
