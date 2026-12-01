-- Biblioteca de músicas fixas do Uniko Wave.
-- O MP3 é a fonte do áudio e do mapa de ritmo; clip_video_id é só o fundo
-- visual do modo Teclado Estelar. Rodar no projeto Supabase PRINCIPAL.

create table if not exists public.uniko_wave_fixed_songs (
  id text primary key,
  nome text not null,
  audio_url text not null,
  audio_path text not null,
  clip_video_id text,
  duration real not null default 0,
  active boolean not null default true,
  sort integer not null default 0,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists uniko_wave_fixed_songs_sort_idx
  on public.uniko_wave_fixed_songs (sort, created_at);

alter table public.uniko_wave_fixed_songs enable row level security;

drop policy if exists uniko_wave_fixed_songs_read on public.uniko_wave_fixed_songs;
create policy uniko_wave_fixed_songs_read on public.uniko_wave_fixed_songs
  for select using (true);
drop policy if exists uniko_wave_fixed_songs_insert on public.uniko_wave_fixed_songs;
create policy uniko_wave_fixed_songs_insert on public.uniko_wave_fixed_songs
  for insert with check (true);
drop policy if exists uniko_wave_fixed_songs_update on public.uniko_wave_fixed_songs;
create policy uniko_wave_fixed_songs_update on public.uniko_wave_fixed_songs
  for update using (true) with check (true);
drop policy if exists uniko_wave_fixed_songs_delete on public.uniko_wave_fixed_songs;
create policy uniko_wave_fixed_songs_delete on public.uniko_wave_fixed_songs
  for delete using (true);

insert into storage.buckets (id, name, public, file_size_limit)
values ('uniko-wave-audio', 'uniko-wave-audio', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;

drop policy if exists "uniko-wave-audio read" on storage.objects;
create policy "uniko-wave-audio read" on storage.objects
  for select using (bucket_id = 'uniko-wave-audio');
drop policy if exists "uniko-wave-audio insert" on storage.objects;
create policy "uniko-wave-audio insert" on storage.objects
  for insert with check (bucket_id = 'uniko-wave-audio');
drop policy if exists "uniko-wave-audio update" on storage.objects;
create policy "uniko-wave-audio update" on storage.objects
  for update using (bucket_id = 'uniko-wave-audio');
drop policy if exists "uniko-wave-audio delete" on storage.objects;
create policy "uniko-wave-audio delete" on storage.objects
  for delete using (bucket_id = 'uniko-wave-audio');
