-- Magazzino Belli Retrò — database Supabase
-- Un'unica tabella "docs" che contiene ogni raccolta dell'app
-- (oggetti, avvisiVendita, ...) come documenti JSON.

create table if not exists public.docs (
  col        text not null,
  id         text not null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
create index if not exists docs_col_idx on public.docs (col);

-- Solo il proprietario (login con questa email) può leggere e scrivere.
create or replace function public.is_owner() returns boolean
language sql stable as $$
  select coalesce(lower(auth.jwt() ->> 'email') = 'mario.morbidelli@gmail.com', false)
$$;

alter table public.docs enable row level security;
drop policy if exists "proprietario" on public.docs;
create policy "proprietario" on public.docs
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- Aggiornamenti in tempo reale (telefono e computer restano allineati)
alter table public.docs replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- Foto: cartella pubblica in lettura (le immagini sono già sugli annunci),
-- caricamento e cancellazione solo per il proprietario.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('foto', 'foto', true, 10485760, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public = true;

drop policy if exists "foto proprietario insert" on storage.objects;
drop policy if exists "foto proprietario update" on storage.objects;
drop policy if exists "foto proprietario delete" on storage.objects;
create policy "foto proprietario insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'foto' and public.is_owner());
create policy "foto proprietario update" on storage.objects for update to authenticated
  using (bucket_id = 'foto' and public.is_owner());
create policy "foto proprietario delete" on storage.objects for delete to authenticated
  using (bucket_id = 'foto' and public.is_owner());
