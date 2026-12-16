-- Central Desenvolvimento: ideias, sprints e tarefas independentes do KanBan.
-- Rodar no projeto Supabase PRINCIPAL depois de supabase_seguranca_auth_helper.sql
-- e supabase_conexao_setorial_salas.sql.

do $$ begin
  if to_regprocedure('public.current_cpf()') is null then
    raise exception 'Execute supabase_seguranca_auth_helper.sql antes desta migração.';
  end if;
end $$;

create unique index if not exists conexao_rooms_desenvolvimento_unico
  on public.conexao_rooms (lower(name))
  where lower(name) = 'desenvolvimento';

insert into public.conexao_rooms (name, descricao, color, position)
select 'Desenvolvimento', 'Quadro da Central de Desenvolvimento', '#3478C8', 9000
where not exists (
  select 1 from public.conexao_rooms where lower(name) = 'desenvolvimento'
);

insert into storage.buckets (id, name, public)
values ('uniko-development', 'uniko-development', false)
on conflict (id) do update set public = false;

insert into public.conexao_lists (title, position, room_id)
select v.title, v.position, r.id
from public.conexao_rooms r
cross join (values
  ('A Fazer', 1000.0),
  ('Em Andamento', 2000.0),
  ('Em Revisão', 3000.0),
  ('Concluído', 4000.0)
) as v(title, position)
where lower(r.name) = 'desenvolvimento'
  and not exists (
    select 1 from public.conexao_lists l where l.room_id = r.id
  );

create or replace function public.development_room_allowed(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select lower(r.name) <> 'desenvolvimento'
      or regexp_replace(coalesce((select current_cpf()), ''), '[^0-9]', '', 'g') = '10829678310'
    from public.conexao_rooms r
    where r.id = p_room_id
  ), true);
$$;

create or replace function public.development_list_allowed(p_list_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select development_room_allowed(l.room_id)
    from public.conexao_lists l
    where l.id = p_list_id
  ), true);
$$;

revoke all on function public.development_room_allowed(uuid) from public;
revoke all on function public.development_list_allowed(uuid) from public;
grant execute on function public.development_room_allowed(uuid), public.development_list_allowed(uuid)
  to anon, authenticated;

drop policy if exists conexao_rooms_all on public.conexao_rooms;
drop policy if exists conexao_rooms_visible on public.conexao_rooms;
create policy conexao_rooms_visible on public.conexao_rooms
  for all
  using (
    lower(name) <> 'desenvolvimento'
    or regexp_replace(coalesce((select current_cpf()), ''), '[^0-9]', '', 'g') = '10829678310'
  )
  with check (
    lower(name) <> 'desenvolvimento'
    or regexp_replace(coalesce((select current_cpf()), ''), '[^0-9]', '', 'g') = '10829678310'
  );

drop policy if exists conexao_lists_all on public.conexao_lists;
drop policy if exists conexao_lists_development_access on public.conexao_lists;
create policy conexao_lists_development_access on public.conexao_lists
  for all
  using ((select development_room_allowed(room_id)))
  with check ((select development_room_allowed(room_id)));

drop policy if exists conexao_cards_all on public.conexao_cards;
drop policy if exists conexao_cards_development_access on public.conexao_cards;
create policy conexao_cards_development_access on public.conexao_cards
  for all
  using ((select development_list_allowed(list_id)))
  with check ((select development_list_allowed(list_id)));

drop policy if exists development_storage_read on storage.objects;
drop policy if exists development_storage_insert on storage.objects;
drop policy if exists development_storage_update on storage.objects;
drop policy if exists development_storage_delete on storage.objects;
create policy development_storage_read on storage.objects
  for select using (
    bucket_id = 'uniko-development'
    and regexp_replace(coalesce((select current_cpf()), ''), '[^0-9]', '', 'g') = '10829678310'
  );
create policy development_storage_insert on storage.objects
  for insert with check (
    bucket_id = 'uniko-development'
    and regexp_replace(coalesce((select current_cpf()), ''), '[^0-9]', '', 'g') = '10829678310'
  );
create policy development_storage_update on storage.objects
  for update
  using (bucket_id = 'uniko-development' and regexp_replace(coalesce((select current_cpf()), ''), '[^0-9]', '', 'g') = '10829678310')
  with check (bucket_id = 'uniko-development' and regexp_replace(coalesce((select current_cpf()), ''), '[^0-9]', '', 'g') = '10829678310');
create policy development_storage_delete on storage.objects
  for delete using (
    bucket_id = 'uniko-development'
    and regexp_replace(coalesce((select current_cpf()), ''), '[^0-9]', '', 'g') = '10829678310'
  );

create table if not exists public.development_ideas (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  author text not null,
  module_name text not null default '',
  category text not null check (category in ('nova_funcionalidade', 'melhoria', 'correcao', 'integracao')),
  priority text not null default 'media' check (priority in ('baixa', 'media', 'alta')),
  status text not null default 'nova' check (status in ('nova', 'em_avaliacao', 'aprovada', 'planejada', 'descartada')),
  kanban_card_id uuid references public.conexao_cards(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.development_idea_comments (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.development_ideas(id) on delete cascade,
  author text not null,
  text text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.development_sprints (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  objective text not null default '',
  starts_on date,
  ends_on date,
  status text not null default 'planejada' check (status in ('planejada', 'ativa', 'concluida')),
  retrospective text not null default '',
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_on is null or ends_on is null or ends_on >= starts_on)
);

create unique index if not exists development_sprints_single_active
  on public.development_sprints (status)
  where status = 'ativa';

create table if not exists public.development_sprint_cards (
  sprint_id uuid not null references public.development_sprints(id) on delete cascade,
  card_id uuid not null unique references public.conexao_cards(id) on delete cascade,
  added_by text not null,
  added_at timestamptz not null default now(),
  primary key (sprint_id, card_id)
);

create table if not exists public.development_sprint_tasks (
  id uuid primary key default gen_random_uuid(),
  sprint_id uuid not null references public.development_sprints(id) on delete cascade,
  title text not null,
  description text not null default '',
  status text not null default 'pendente' check (status in ('pendente', 'em_andamento', 'concluida')),
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.development_profiles (
  id text primary key,
  name text not null,
  area text not null default '',
  current_activity text not null default '',
  next_focus text not null default '',
  updated_at timestamptz,
  updated_by text
);

insert into public.development_profiles (id, name, area)
values
  ('nicolas', 'Nicolas Andrade Barboza', 'Desenvolvimento'),
  ('integrante_2', 'Integrante 2', 'A definir')
on conflict (id) do nothing;

create table if not exists public.development_events (
  id uuid primary key default gen_random_uuid(),
  actor text not null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  summary text not null,
  created_at timestamptz not null default now()
);

create index if not exists development_ideas_created_idx
  on public.development_ideas (created_at desc);
create index if not exists development_comments_idea_idx
  on public.development_idea_comments (idea_id, created_at);
create index if not exists development_sprints_status_idx
  on public.development_sprints (status, starts_on);
create index if not exists development_sprint_cards_sprint_idx
  on public.development_sprint_cards (sprint_id);
create index if not exists development_sprint_tasks_sprint_idx
  on public.development_sprint_tasks (sprint_id, created_at);
create index if not exists development_events_created_idx
  on public.development_events (created_at desc);

create or replace function public.convert_development_idea_to_card(p_idea_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  idea_row public.development_ideas%rowtype;
  target_list uuid;
  next_position double precision;
  new_card uuid;
  actor_name text;
begin
  if regexp_replace(coalesce((select current_cpf()), ''), '[^0-9]', '', 'g') <> '10829678310' then
    raise exception 'Acesso não autorizado.';
  end if;

  select * into idea_row
    from public.development_ideas
   where id = p_idea_id
   for update;
  if not found then
    raise exception 'Ideia não encontrada.';
  end if;
  if idea_row.kanban_card_id is not null then
    raise exception 'Esta ideia já está vinculada a uma tarefa.';
  end if;

  select l.id into target_list
    from public.conexao_lists l
    join public.conexao_rooms r on r.id = l.room_id
   where lower(r.name) = 'desenvolvimento'
   order by case when l.title ilike '%a fazer%' or l.title ilike '%backlog%' or l.title ilike '%to do%' then 0 else 1 end,
            l.position
   limit 1;
  if target_list is null then
    raise exception 'O quadro KanBan ainda não tem colunas.';
  end if;

  select coalesce(max(position), 0) + 1000 into next_position
    from public.conexao_cards
   where list_id = target_list;
  actor_name := coalesce((select current_name()), 'Nicolas Andrade Barboza');

  insert into public.conexao_cards (list_id, position, title, description, created_by, history)
  values (
    target_list, next_position, idea_row.title, idea_row.description, actor_name,
    jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid()::text,
      'who', actor_name,
      'text', 'criou a tarefa a partir da ideia “' || idea_row.title || '”',
      'at', now()
    ))
  )
  returning id into new_card;

  update public.development_ideas
     set kanban_card_id = new_card, status = 'planejada', updated_at = now()
   where id = p_idea_id;

  insert into public.development_events (actor, action, entity_type, entity_id, summary)
  values (actor_name, 'converteu em tarefa', 'ideia', p_idea_id,
          'Transformou a ideia “' || idea_row.title || '” em tarefa do KanBan');
  return new_card;
end;
$$;

create or replace function public.finish_development_sprint(p_sprint_id uuid, p_transfer_to uuid default null)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if regexp_replace(coalesce((select current_cpf()), ''), '[^0-9]', '', 'g') <> '10829678310' then
    raise exception 'Acesso não autorizado.';
  end if;

  if not exists (
    select 1 from public.development_sprints
    where id = p_sprint_id and status = 'ativa'
  ) then
    raise exception 'A Sprint não está em andamento.';
  end if;

  if p_transfer_to is not null and not exists (
    select 1 from public.development_sprints
    where id = p_transfer_to and status = 'planejada'
  ) then
    raise exception 'A Sprint de destino não está planejada.';
  end if;

  if p_transfer_to is not null then
    update public.development_sprint_tasks
       set sprint_id = p_transfer_to, updated_at = now()
     where sprint_id = p_sprint_id
       and status <> 'concluida';
  end if;

  update public.development_sprints
     set status = 'concluida', updated_at = now()
   where id = p_sprint_id;

  insert into public.development_events (actor, action, entity_type, entity_id, summary)
  values (
    coalesce((select current_name()), 'Nicolas Andrade Barboza'),
    'encerrou', 'sprint', p_sprint_id,
    'Encerrou a Sprint ' || (select name from public.development_sprints where id = p_sprint_id)
  );
end;
$$;

revoke all on function public.finish_development_sprint(uuid, uuid) from public;
grant execute on function public.finish_development_sprint(uuid, uuid) to anon, authenticated;
revoke all on function public.convert_development_idea_to_card(uuid) from public;
grant execute on function public.convert_development_idea_to_card(uuid) to anon, authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'development_ideas',
    'development_idea_comments',
    'development_sprints',
    'development_sprint_cards',
    'development_sprint_tasks',
    'development_profiles',
    'development_events'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || '_nicolas_only', table_name);
    execute format(
      'create policy %I on public.%I for all using (regexp_replace(coalesce((select current_cpf()), ''''), ''[^0-9]'', '''', ''g'') = ''10829678310'') with check (regexp_replace(coalesce((select current_cpf()), ''''), ''[^0-9]'', '''', ''g'') = ''10829678310'')',
      table_name || '_nicolas_only', table_name
    );
  end loop;
end $$;

do $$ begin
  begin execute 'alter publication supabase_realtime add table public.development_ideas'; exception when duplicate_object then null; end;
  begin execute 'alter publication supabase_realtime add table public.development_idea_comments'; exception when duplicate_object then null; end;
  begin execute 'alter publication supabase_realtime add table public.development_sprints'; exception when duplicate_object then null; end;
  begin execute 'alter publication supabase_realtime add table public.development_sprint_cards'; exception when duplicate_object then null; end;
  begin execute 'alter publication supabase_realtime add table public.development_sprint_tasks'; exception when duplicate_object then null; end;
  begin execute 'alter publication supabase_realtime add table public.development_profiles'; exception when duplicate_object then null; end;
  begin execute 'alter publication supabase_realtime add table public.development_events'; exception when duplicate_object then null; end;
end $$;
