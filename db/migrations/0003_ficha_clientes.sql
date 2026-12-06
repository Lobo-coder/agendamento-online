-- =====================================================================
-- Ficha da cliente: e-mail (opcional) e observações (preferências, cuidados, alergias).
-- Tudo continua ligado ao ID da cliente; o WhatsApp segue único.
--
-- Só acrescenta: clientes que já existem ficam sem e-mail e sem observações.
-- =====================================================================

alter table clientes add column if not exists email text
  check (email is null or (char_length(email) <= 120 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));
alter table clientes add column if not exists observacoes text not null default ''
  check (char_length(observacoes) <= 1000);

-- busca por nome na lista de clientes
create index if not exists clientes_nome_idx on clientes (lower(nome));
