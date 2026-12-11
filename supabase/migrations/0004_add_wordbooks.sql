create table public.wordbooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  default_wordbook_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_preferences_default_wordbook_fk
    foreign key (user_id, default_wordbook_id)
    references public.wordbooks(user_id, id)
);

alter table public.wordbooks enable row level security;
alter table public.user_preferences enable row level security;

create policy "Users own their wordbooks" on public.wordbooks
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users own their preferences" on public.user_preferences
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.create_default_wordbook(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_default uuid;
begin
  if p_user_id is null then
    raise exception 'user id is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  select default_wordbook_id
    into existing_default
    from public.user_preferences
   where user_id = p_user_id
   for update;

  if existing_default is not null then
    return existing_default;
  end if;

  insert into public.wordbooks (user_id, name)
  values (p_user_id, 'Default')
  on conflict (user_id, name) do update
    set updated_at = now()
  returning id into existing_default;

  insert into public.user_preferences (user_id, default_wordbook_id)
  values (p_user_id, existing_default);

  return existing_default;
end;
$$;

create or replace function public.ensure_default_wordbook()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'authenticated user is required';
  end if;

  return public.create_default_wordbook(current_user_id);
end;
$$;

create or replace function public.handle_new_user_wordbook()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.create_default_wordbook(new.id);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_wordbook on auth.users;
create trigger on_auth_user_created_wordbook
  after insert on auth.users
  for each row execute procedure public.handle_new_user_wordbook();

revoke all on function public.create_default_wordbook(uuid) from public;
revoke all on function public.ensure_default_wordbook() from public;
grant execute on function public.ensure_default_wordbook() to authenticated;

insert into public.wordbooks (user_id, name)
select id, 'Default'
  from auth.users
on conflict (user_id, name) do nothing;

insert into public.user_preferences (user_id, default_wordbook_id)
select u.id, w.id
  from auth.users u
  join public.wordbooks w on w.user_id = u.id and w.name = 'Default'
on conflict (user_id) do nothing;

alter table public.items add column wordbook_id uuid;

update public.items i
   set wordbook_id = p.default_wordbook_id
  from public.user_preferences p
 where p.user_id = i.user_id;

do $$
begin
  if exists (select 1 from public.items where wordbook_id is null) then
    raise exception 'cannot assign every item to a default wordbook';
  end if;

  if exists (
    select wordbook_id, key
      from public.items
     group by wordbook_id, key
    having count(*) > 1
  ) then
    raise exception 'duplicate item key exists; repair data before adding wordbook uniqueness';
  end if;
end;
$$;

alter table public.items alter column wordbook_id set not null;

alter table public.items
  add constraint items_user_wordbook_fk
  foreign key (user_id, wordbook_id)
  references public.wordbooks(user_id, id)
  on delete cascade;

alter table public.items
  add constraint items_wordbook_key_unique unique (wordbook_id, key);

create index if not exists items_wordbook_created_at_id_idx
  on public.items (wordbook_id, created_at desc, id desc);

create index if not exists items_wordbook_next_review_at_idx
  on public.items (wordbook_id, next_review_at);
