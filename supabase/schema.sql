-- =====================================================================
-- NA BRASA BRAZILÂNDIA — Cartão Fidelidade
-- Execute este arquivo inteiro no Supabase: SQL Editor > New query > Run
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------- Normalização de telefone (guarda só DDD + número) ----------
create or replace function public.norm_tel(t text) returns text
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(t,''), '\D', '', 'g');
begin
  if length(d) in (12,13) and left(d,2) = '55' then d := substr(d,3); end if;
  return d;
end $$;

-- ------------------------------ TABELAS ------------------------------
create table if not exists public.administradores (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  papel     text not null default 'admin' check (papel in ('dono','admin')),
  criado_em timestamptz not null default now()
);

create table if not exists public.clientes (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null check (length(trim(nome)) >= 3),
  telefone       text not null unique check (telefone ~ '^[0-9]{10,11}$'),
  endereco       text not null check (length(trim(endereco)) >= 3),
  carimbos       int  not null default 0 check (carimbos between 0 and 10),
  resgates       int  not null default 0 check (resgates >= 0),
  ultimo_carimbo timestamptz,
  codigo         text not null unique default encode(gen_random_bytes(12),'hex'),
  criado_em      timestamptz not null default now()
);

create table if not exists public.historico (
  id            bigint generated always as identity primary key,
  cliente_id    uuid not null references public.clientes(id) on delete cascade,
  data          timestamptz not null default now(),
  tipo          text not null check (tipo in ('carimbo','desfazer','resgate')),
  descricao     text,
  valor         numeric(10,2) check (valor is null or valor >= 0),
  carimbos_apos int not null,
  desfeito      boolean not null default false,
  admin_id      uuid default auth.uid()
);
create index if not exists historico_cliente_idx on public.historico(cliente_id, data desc);

create table if not exists public.configuracoes (
  id            int primary key default 1 check (id = 1),
  whatsapp      text check (whatsapp is null or whatsapp ~ '^[0-9]{12,13}$'),
  nome_loja     text not null default 'Na Brasa Brazilândia',
  atualizado_em timestamptz not null default now()
);
insert into public.configuracoes(id) values (1) on conflict do nothing;

-- Espelho PÚBLICO e anônimo do cartão (sem nome, telefone ou endereço).
-- É a única tabela que o Realtime transmite para o cliente.
create table if not exists public.cartoes_publicos (
  codigo         text primary key,
  carimbos       int not null,
  resgates       int not null,
  ultimo_carimbo timestamptz
);

-- ------------------------------ HELPERS ------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from administradores where user_id = auth.uid());
$$;
create or replace function public.sou_admin() returns boolean
language sql stable security definer set search_path = public as $$ select public.is_admin(); $$;

create or replace function public.existe_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from administradores);
$$;

-- Primeiro acesso: o primeiro usuário logado vira "dono". Depois disso, nunca mais.
create or replace function public.reivindicar_primeiro_admin() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Faça login primeiro'; end if;
  lock table administradores in exclusive mode;
  if exists (select 1 from administradores) then
    raise exception 'Já existe um administrador. Peça acesso ao dono.';
  end if;
  insert into administradores(user_id, papel) values (auth.uid(), 'dono');
end $$;

-- ------------------------------ TRIGGERS -----------------------------
create or replace function public.tg_clientes_norm() returns trigger
language plpgsql as $$
begin
  new.telefone := public.norm_tel(new.telefone);
  new.nome := regexp_replace(trim(new.nome), '\s+', ' ', 'g');
  new.endereco := trim(new.endereco);
  return new;
end $$;
drop trigger if exists clientes_norm on public.clientes;
create trigger clientes_norm before insert or update on public.clientes
  for each row execute function public.tg_clientes_norm();

create or replace function public.tg_sync_cartao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from cartoes_publicos where codigo = old.codigo; return old;
  end if;
  insert into cartoes_publicos values (new.codigo, new.carimbos, new.resgates, new.ultimo_carimbo)
  on conflict (codigo) do update
    set carimbos = excluded.carimbos, resgates = excluded.resgates, ultimo_carimbo = excluded.ultimo_carimbo;
  return new;
end $$;
drop trigger if exists clientes_sync on public.clientes;
create trigger clientes_sync after insert or update or delete on public.clientes
  for each row execute function public.tg_sync_cartao();

-- ----------------------- CONSULTA PÚBLICA (cliente) ------------------
-- Devolve SOMENTE: primeiro nome, código, carimbos, resgates e último carimbo.
create or replace function public.cliente_por_telefone(p_tel text)
returns table(primeiro_nome text, codigo text, carimbos int, resgates int, ultimo_carimbo timestamptz)
language sql stable security definer set search_path = public as $$
  select split_part(nome, ' ', 1), codigo, carimbos, resgates, ultimo_carimbo
  from clientes where telefone = public.norm_tel(p_tel) and length(public.norm_tel(p_tel)) >= 10;
$$;

-- ----------------------- OPERAÇÕES DA LOJA ---------------------------
create or replace function public.carimbar(p_cliente uuid, p_descricao text default null, p_valor numeric default null)
returns int language plpgsql security definer set search_path = public as $$
declare c int;
begin
  if not is_admin() then raise exception 'Acesso negado'; end if;
  if p_valor is not null and p_valor < 0 then raise exception 'Valor inválido'; end if;
  select carimbos into c from clientes where id = p_cliente for update;
  if not found then raise exception 'Cliente não encontrado'; end if;
  if c >= 10 then raise exception 'Cartão completo: faça o resgate antes de carimbar'; end if;
  update clientes set carimbos = c + 1, ultimo_carimbo = now() where id = p_cliente;
  insert into historico(cliente_id, tipo, descricao, valor, carimbos_apos)
  values (p_cliente, 'carimbo', nullif(trim(left(p_descricao, 300)), ''), p_valor, c + 1);
  return c + 1;
end $$;

create or replace function public.desfazer_carimbo(p_cliente uuid)
returns int language plpgsql security definer set search_path = public as $$
declare c int; h bigint;
begin
  if not is_admin() then raise exception 'Acesso negado'; end if;
  select carimbos into c from clientes where id = p_cliente for update;
  if not found then raise exception 'Cliente não encontrado'; end if;
  if c < 1 then raise exception 'Não há carimbo para desfazer'; end if;
  select id into h from historico
   where cliente_id = p_cliente and tipo = 'carimbo' and not desfeito
   order by data desc, id desc limit 1;
  if h is null then raise exception 'Nenhum carimbo encontrado no histórico'; end if;
  update historico set desfeito = true where id = h;   -- original preservado, só marcado
  update clientes set carimbos = c - 1,
    ultimo_carimbo = (select max(data) from historico where cliente_id = p_cliente and tipo = 'carimbo' and not desfeito)
  where id = p_cliente;
  insert into historico(cliente_id, tipo, descricao, carimbos_apos)
  values (p_cliente, 'desfazer', 'Carimbo do registro #' || h || ' desfeito', c - 1);
  return c - 1;
end $$;

create or replace function public.resgatar(p_cliente uuid)
returns int language plpgsql security definer set search_path = public as $$
declare c int;
begin
  if not is_admin() then raise exception 'Acesso negado'; end if;
  select carimbos into c from clientes where id = p_cliente for update;
  if not found then raise exception 'Cliente não encontrado'; end if;
  if c < 10 then raise exception 'São necessários 10 carimbos para o resgate'; end if;
  update clientes set carimbos = c - 10, resgates = resgates + 1 where id = p_cliente;
  insert into historico(cliente_id, tipo, descricao, carimbos_apos)
  values (p_cliente, 'resgate', 'Hambúrguer grátis resgatado', c - 10);
  return c - 10;
end $$;

-- ------------------------------- RLS ---------------------------------
alter table public.administradores  enable row level security;
alter table public.clientes         enable row level security;
alter table public.historico        enable row level security;
alter table public.configuracoes    enable row level security;
alter table public.cartoes_publicos enable row level security;

drop policy if exists adm_self on public.administradores;
create policy adm_self on public.administradores for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists cli_admin on public.clientes;
create policy cli_admin on public.clientes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists hist_admin on public.historico;
create policy hist_admin on public.historico for select to authenticated using (public.is_admin());

drop policy if exists cfg_read on public.configuracoes;
create policy cfg_read on public.configuracoes for select using (true);
drop policy if exists cfg_admin on public.configuracoes;
create policy cfg_admin on public.configuracoes for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists pub_read on public.cartoes_publicos;
create policy pub_read on public.cartoes_publicos for select using (true);

-- --------------------------- PERMISSÕES ------------------------------
revoke all on public.clientes, public.historico, public.administradores, public.cartoes_publicos from anon;
revoke insert, update, delete on public.clientes from authenticated;
-- Admin só edita dados cadastrais; carimbos/resgates mudam apenas pelas funções acima.
grant select, delete on public.clientes to authenticated;
grant insert (nome, telefone, endereco), update (nome, telefone, endereco) on public.clientes to authenticated;
revoke insert, update, delete on public.historico, public.cartoes_publicos from authenticated;
revoke insert, update, delete on public.administradores from anon, authenticated;
grant select on public.cartoes_publicos to anon, authenticated;
grant select on public.configuracoes to anon, authenticated;

revoke execute on function public.carimbar(uuid,text,numeric), public.desfazer_carimbo(uuid),
  public.resgatar(uuid), public.reivindicar_primeiro_admin() from public, anon;
grant execute on function public.carimbar(uuid,text,numeric), public.desfazer_carimbo(uuid),
  public.resgatar(uuid), public.reivindicar_primeiro_admin(), public.sou_admin() to authenticated;
grant execute on function public.cliente_por_telefone(text), public.existe_admin() to anon, authenticated;

-- ----------------------------- REALTIME ------------------------------
do $$ begin
  alter publication supabase_realtime add table public.cartoes_publicos;
exception when duplicate_object then null; end $$;
