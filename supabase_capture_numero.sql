-- "Capture o Número" — sorteio de números da sorte (1 a 100), mesmo mecanismo do
-- "Capture o Uniko" (arremesso do assistente, até 5 vagas por evento), só que sem
-- recompensa em Prismas por enquanto (só captura + coleção) e sem tema/cenário por
-- número. A CONFIG do evento (ativo? janela? quais números?) fica em `settings`,
-- chave 'capture_numero_config' (igual o Uniko usa 'capture_uniko_config') — esta
-- tabela guarda só o histórico/coleção de quem capturou. Rode no SQL Editor do
-- Supabase (idempotente, seguro rodar de novo).

create table if not exists public.capture_numero_captures (
  id            bigint generated always as identity primary key,
  player        text not null,
  numero_value  integer not null,
  captured_at   timestamptz not null default now()
);

-- Um player nunca captura o MESMO número duas vezes (upsert com onConflict usa isto).
create unique index if not exists capture_numero_captures_player_numero_uidx
  on public.capture_numero_captures (player, numero_value);

-- Varrer a coleção de um jogador rapidamente.
create index if not exists capture_numero_player_idx on public.capture_numero_captures (player, captured_at desc);

alter table public.capture_numero_captures enable row level security;

drop policy if exists capture_numero_read   on public.capture_numero_captures;
drop policy if exists capture_numero_insert on public.capture_numero_captures;
drop policy if exists capture_numero_delete on public.capture_numero_captures;

create policy capture_numero_read   on public.capture_numero_captures for select using (true);
create policy capture_numero_insert on public.capture_numero_captures for insert with check (true);
create policy capture_numero_delete on public.capture_numero_captures for delete using (true);

-- Reserva globalmente os números já distribuídos no modo "um número diferente por vaga".
create table if not exists public.capture_numero_issued (
  numero_value integer primary key check (numero_value between 1 and 100),
  event_id     text not null,
  player       text not null,
  captured_at  timestamptz not null default now()
);

alter table public.capture_numero_issued enable row level security;

drop policy if exists capture_numero_issued_read on public.capture_numero_issued;
drop policy if exists capture_numero_issued_insert on public.capture_numero_issued;
drop policy if exists capture_numero_issued_delete on public.capture_numero_issued;
revoke all on table public.capture_numero_issued from public, anon, authenticated;

-- Marca números já existentes como distribuídos, sem apagar capturas históricas.
insert into public.capture_numero_issued (numero_value, event_id, player, captured_at)
select distinct on (numero_value) numero_value, '__legacy__', player, captured_at
from public.capture_numero_captures
order by numero_value, captured_at, player
on conflict (numero_value) do nothing;

-- ── Vagas do evento: até 10 capturadores por evento (event_id, player), 1 slot cada ──
create table if not exists public.capture_numero_event (
  event_id      text not null,
  player        text not null,
  numero_value  integer,
  slot          integer,
  captured_at   timestamptz not null default now(),
  primary key (event_id, player)
);

-- No máximo 1 pessoa por slot, por evento.
create unique index if not exists capture_numero_event_slot_uidx
  on public.capture_numero_event (event_id, slot) where slot is not null;

alter table public.capture_numero_event enable row level security;

drop policy if exists capture_numero_event_read   on public.capture_numero_event;
drop policy if exists capture_numero_event_insert on public.capture_numero_event;
drop policy if exists capture_numero_event_delete on public.capture_numero_event;

create policy capture_numero_event_read   on public.capture_numero_event for select using (true);
create policy capture_numero_event_insert on public.capture_numero_event for insert with check (true);
create policy capture_numero_event_delete on public.capture_numero_event for delete using (true);

-- Função atômica: tenta ocupar o PRÓXIMO slot livre (1 a p_max_winners) pra esse
-- evento+jogador. Mesma lógica de supabase_capture_uniko_multi.sql (capture_uniko_try):
-- tenta slot por slot com INSERT direto — o índice único acima garante que só um
-- jogador ganha cada slot mesmo com duas tentativas simultâneas (unique_violation
-- no perdedor, que passa pro próximo slot).
--
-- p_numero_values (ago/2026, corrige bug): recebe a lista INTEIRA de números
-- candidatos (`cfg.slotNumeroValues`) em vez de um único número já
-- escolhido pelo cliente. Antes, cada navegador ADIVINHAVA seu número a partir
-- de quantos vencedores ele via localmente (`winners.length`, defasado por
-- realtime/poll) e mandava esse palpite pronto — duas pessoas capturando quase
-- ao mesmo tempo, cada uma achando que era "a próxima vaga livre", mandavam o
-- MESMO número, mesmo a função aqui atribuindo corretamente vagas DIFERENTES
-- pra cada uma (o índice do array nunca era conferido contra a vaga real).
-- No modo p_unique_numbers, uma PK global reserva o número junto com a vaga e a
-- coleção, impedindo que eventos diários distribuam de novo números já com dono.
drop function if exists public.capture_numero_try(text, text, integer, integer);
drop function if exists public.capture_numero_try(text, text, integer[], integer);
drop function if exists public.capture_numero_try(text, text, integer[], integer, boolean);

create or replace function public.capture_numero_try(
  p_event_id text, p_player text, p_numero_values integer[], p_max_winners integer default 3,
  p_unique_numbers boolean default false
) returns table(ok boolean, already_mine boolean, is_full boolean, numero_value integer) as $$
declare
  v_slot    integer;
  v_count   integer;
  v_max     integer := greatest(1, least(coalesce(p_max_winners, 3), 10));
  v_num     integer;
  v_claimed integer;
  v_seen    integer[];
begin
  if exists (select 1 from public.capture_numero_event where event_id = p_event_id and player = p_player) then
    return query select false, true, false, null::integer;
    return;
  end if;

  select count(*) into v_count from public.capture_numero_event where event_id = p_event_id;
  if v_count >= v_max then
    return query select false, false, true, null::integer;
    return;
  end if;

  if p_unique_numbers then
    for v_slot in 1..v_max loop
      v_seen := array[]::integer[];
      foreach v_num in array coalesce(p_numero_values, array[]::integer[]) loop
        if v_num is null or v_num < 1 or v_num > 100 or v_num = any(v_seen) then
          continue;
        end if;
        v_seen := array_append(v_seen, v_num);

        begin
          if exists (select 1 from public.capture_numero_captures c where c.numero_value = v_num) then
            continue;
          end if;

          insert into public.capture_numero_issued (numero_value, event_id, player, captured_at)
          values (v_num, p_event_id, p_player, now())
          on conflict (numero_value) do nothing;
          get diagnostics v_claimed = row_count;
          if v_claimed = 0 then
            continue;
          end if;

          insert into public.capture_numero_event (event_id, player, numero_value, slot, captured_at)
          values (p_event_id, p_player, v_num, v_slot, now());

          insert into public.capture_numero_captures (player, numero_value, captured_at)
          values (p_player, v_num, now())
          on conflict (player, numero_value) do nothing;

          return query select true, false, false, v_num;
          return;
        exception when unique_violation then
          if exists (select 1 from public.capture_numero_event where event_id = p_event_id and player = p_player) then
            return query select false, true, false, null::integer;
            return;
          end if;
          continue;
        end;
      end loop;
    end loop;

    return query select false, false, true, null::integer;
    return;
  end if;

  for v_slot in 1..v_max loop
    begin
      -- p_numero_values pode vir mais curto que v_max em configs antigas — trava
      -- no último valor disponível em vez de estourar o array.
      v_num := p_numero_values[least(v_slot, greatest(array_length(p_numero_values, 1), 1))];
      insert into public.capture_numero_event (event_id, player, numero_value, slot, captured_at)
      values (p_event_id, p_player, v_num, v_slot, now());
      return query select true, false, false, v_num;
      return;
    exception when unique_violation then
      if exists (select 1 from public.capture_numero_event where event_id = p_event_id and player = p_player) then
        return query select false, true, false, null::integer;
        return;
      end if;
      continue; -- esse slot foi pego por outra pessoa nesse exato instante — tenta o próximo
    end;
  end loop;

  -- todos os slots foram preenchidos entre a checagem do count e a tentativa (corrida rara)
  return query select false, false, true, null::integer;
end;
$$ language plpgsql security definer set search_path = pg_catalog, public, pg_temp;

grant execute on function public.capture_numero_try(text, text, integer[], integer, boolean) to anon, authenticated;

create or replace function public.capture_numero_delete_number(p_numero_value integer)
returns integer as $$
declare
  v_deleted integer;
begin
  delete from public.capture_numero_captures where numero_value = p_numero_value;
  get diagnostics v_deleted = row_count;
  delete from public.capture_numero_issued where numero_value = p_numero_value;
  return v_deleted;
end;
$$ language plpgsql security definer set search_path = pg_catalog, public, pg_temp;

grant execute on function public.capture_numero_delete_number(integer) to anon, authenticated;

create or replace function public.capture_numero_reset(p_player text default null)
returns integer as $$
declare
  v_numbers integer[];
  v_deleted integer;
begin
  if p_player is null then
    delete from public.capture_numero_captures;
    get diagnostics v_deleted = row_count;
    delete from public.capture_numero_event;
    delete from public.capture_numero_issued;
    return v_deleted;
  end if;

  select array_agg(distinct numero_value)
    into v_numbers
    from public.capture_numero_captures
    where player = p_player;

  delete from public.capture_numero_captures where player = p_player;
  get diagnostics v_deleted = row_count;
  delete from public.capture_numero_event where player = p_player;
  delete from public.capture_numero_issued i
    where i.numero_value = any(coalesce(v_numbers, array[]::integer[]))
      and not exists (
        select 1 from public.capture_numero_captures c
        where c.numero_value = i.numero_value
      );
  return v_deleted;
end;
$$ language plpgsql security definer set search_path = pg_catalog, public, pg_temp;

grant execute on function public.capture_numero_reset(text) to anon, authenticated;

-- ── Realtime (mesmo padrão de supabase_capture_uniko_realtime.sql) — o "Spawnar
--    agora" e a captura por outra pessoa propagam ~na hora pra todo mundo. ──
alter table public.capture_numero_event replica identity full;
alter table public.capture_numero_captures replica identity full;

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  -- `settings` provavelmente já foi adicionada pelo supabase_capture_uniko_realtime.sql;
  -- a checagem abaixo cobre os dois casos (já adicionada ou não) sem duplicar.
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'settings'
  ) then
    alter publication supabase_realtime add table public.settings;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'capture_numero_event'
  ) then
    alter publication supabase_realtime add table public.capture_numero_event;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'capture_numero_captures'
  ) then
    alter publication supabase_realtime add table public.capture_numero_captures;
  end if;
end $$;

-- Conferência — deve retornar as linhas de settings, capture_numero_event e capture_numero_captures.
select schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and tablename in ('settings', 'capture_numero_event', 'capture_numero_captures')
order by tablename;

notify pgrst, 'reload schema';
