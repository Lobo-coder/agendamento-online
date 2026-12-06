-- =====================================================================
-- Dados dos TESTES de integração (src/lib/*.integration.test.ts, db/schema.test.ts).
-- Fica separado de db/seed.sql para que cada cliente troque o seed dele sem quebrar os testes.
-- Os testes contam com estes serviços (nomes, valores e durações) e com o horário de terça a sábado, 09:00–18:00.
-- =====================================================================

update configuracoes set
  nome_negocio       = 'Studio Exemplo',
  slogan             = 'Agendamento online · Cidade – UF',
  hero_titulo        = 'Seu horário marcado, sem esperar resposta.',
  hero_subtitulo     = 'Escolha o serviço, veja o valor e a duração e marque um horário livre na agenda, a qualquer hora do dia.',
  sobre              = 'Texto de apresentação do negócio: quem atende, onde fica e o que torna o atendimento especial. Troque pelo texto do cliente.',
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

-- Terça a sábado, 09:00 às 18:00 (os testes contam com este horário).
update horarios_funcionamento set atende = true, abre = '09:00', fecha = '18:00', pausa_inicio = null, pausa_fim = null where dia_semana between 2 and 6;
update horarios_funcionamento set atende = false where dia_semana in (0, 1);

insert into recursos (nome, ordem)
select * from (values
  ('Profissional', 1)
) as v(nome, ordem)
where not exists (select 1 from recursos);

insert into servicos (nome, descricao, preco_centavos, duracao_minutos, ordem)
select * from (values
  ('Manicure e pedicure',              'Descrição curta do serviço: o que inclui e para quem é.', 6500,  90,  1),
  ('Manicure ou pedicure',             'Descrição curta do serviço: o que inclui e para quem é.', 3700,  45,  2),
  ('Só esmaltação tradicional',        'Descrição curta do serviço: o que inclui e para quem é.', 3000,  30,  3),
  ('Blindagem',                        'Descrição curta do serviço: o que inclui e para quem é.', 7000,  60,  4),
  ('Banho de gel',                     'Descrição curta do serviço: o que inclui e para quem é.', 12000, 90,  5),
  ('Alongamento molde F1',             'Descrição curta do serviço: o que inclui e para quem é.', 15000, 150, 6),
  ('Remoção de gel',                   'Descrição curta do serviço: o que inclui e para quem é.', 3000,  30,  7),
  ('Reposição de unha',                'Descrição curta do serviço: o que inclui e para quem é.', 1200,  30,  8),
  ('Plástica dos pés (sessão)',        'Descrição curta do serviço: o que inclui e para quem é.', 6000,  60,  9),
  ('Design de sobrancelhas',           'Descrição curta do serviço: o que inclui e para quem é.', 4000,  30, 10),
  ('Design de sobrancelhas com henna', 'Descrição curta do serviço: o que inclui e para quem é.', 5500,  45, 11),
  ('Dermaplaning facial',              'Descrição curta do serviço: o que inclui e para quem é.', 9500,  60, 12)
) as v(nome, descricao, preco_centavos, duracao_minutos, ordem)
where not exists (select 1 from servicos);

insert into servico_recursos (servico_id, recurso_id)
select s.id, r.id from servicos s cross join recursos r
on conflict do nothing;
