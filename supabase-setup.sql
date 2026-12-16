-- =====================================================================
--  INVENTÁRIO ROTATIVO — MOBIT
--  Cole TODO este arquivo no SQL Editor do Supabase e clique em RUN.
-- =====================================================================

-- 1) Saldo vindo do Protheus (Consulta Saldo Estoque) — substituído a cada importação
create table if not exists public.saldo (
  key         text primary key,            -- filial|codigo|armazem
  filial      text not null default '',
  cod         text not null,
  descricao   text,
  armazem     text not null,
  arm_desc    text,
  tipo        text,
  grupo       text,
  qtd         numeric not null default 0,
  valor       numeric not null default 0,  -- valor total em estoque (B2_VATU1)
  custo       numeric not null default 0,  -- custo unitário (B2_CM1)
  atualizado_em timestamptz default now()
);

-- 2) Contagens. saldo_snap é o saldo "congelado" no momento da contagem:
--    importar um saldo novo NUNCA altera esse campo.
create table if not exists public.contagens (
  id            uuid primary key default gen_random_uuid(),
  key           text not null,             -- filial|codigo|armazem
  filial        text not null default '',
  cod           text not null,
  descricao     text,
  armazem       text not null,
  data          date not null default current_date,
  conferente    text,
  c1            numeric,
  c2            numeric,
  c3            numeric,
  saldo_snap    numeric not null default 0,
  custo         numeric not null default 0,
  status        text not null default 'ABERTA' check (status in ('ABERTA','CONFERIDA')),
  justificativa text,
  rodada        int  not null default 1,
  criado_por    text,
  criado_em     timestamptz default now(),
  conferido_em  timestamptz
);
create index if not exists contagens_key_idx  on public.contagens (key);
create index if not exists contagens_data_idx on public.contagens (data);

-- 3) Configurações (conferentes, escopo, data da última importação)
create table if not exists public.config (
  k text primary key,
  v jsonb
);

-- 4) Segurança: só usuários LOGADOS (criados em Authentication > Users) acessam
alter table public.saldo      enable row level security;
alter table public.contagens  enable row level security;
alter table public.config     enable row level security;

drop policy if exists "auth_all" on public.saldo;
drop policy if exists "auth_all" on public.contagens;
drop policy if exists "auth_all" on public.config;
create policy "auth_all" on public.saldo     for all to authenticated using (true) with check (true);
create policy "auth_all" on public.contagens for all to authenticated using (true) with check (true);
create policy "auth_all" on public.config    for all to authenticated using (true) with check (true);

-- 5) Atualização em tempo real entre os conferentes
do $$ begin
  alter publication supabase_realtime add table public.contagens;
exception when duplicate_object then null; end $$;
