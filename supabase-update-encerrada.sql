-- Histórico de contagens encerradas
-- Cole no SQL Editor do Supabase e clique em RUN (pode rodar mais de uma vez).
alter table public.contagens add column if not exists encerrada boolean;
alter table public.contagens add column if not exists encerrada_em timestamptz;
