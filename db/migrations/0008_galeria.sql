-- =====================================================================
-- Galeria do site e foto de serviço, editáveis pelo painel.
--
--   galeria: as fotos do carrossel da página inicial (a profissional sobe, apaga e muda a ordem).
--            Começa vazia.
--   servicos.foto_url: foto opcional do serviço.
--
-- Só acrescenta; nada que já existe muda.
-- =====================================================================

create table if not exists galeria (
  id         uuid primary key default gen_random_uuid(),
  url        text not null check (char_length(url) between 1 and 500),
  alt        text not null default '' check (char_length(alt) <= 160),
  ordem      integer not null default 0,
  criado_em  timestamptz not null default now()
);
create index if not exists galeria_ordem_idx on galeria (ordem, criado_em);

alter table servicos add column if not exists foto_url text check (foto_url is null or char_length(foto_url) <= 500);
