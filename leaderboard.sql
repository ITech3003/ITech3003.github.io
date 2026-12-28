-- ITech3003 reaction leaderboard
-- Run once in Supabase: SQL Editor > New query > paste > Run.

create table if not exists public.reaction_scores (
  id          uuid        primary key default gen_random_uuid(),
  username    text        not null check (username ~ '^[A-Za-z0-9_.-]{3,16}$'),
  reaction_ms integer     not null check (reaction_ms between 100 and 2000),
  created_at  timestamptz not null default now()
);

-- Secret token, known only to the browser that published the result.
alter table public.reaction_scores add column if not exists delete_token uuid;

create index if not exists reaction_scores_rank_idx
  on public.reaction_scores (reaction_ms, created_at, id);
create index if not exists reaction_scores_time_idx
  on public.reaction_scores (created_at);

-- Privileges: visitors may read everything except delete_token.
-- id and created_at are always set by the database. No update, no direct delete.
revoke all on public.reaction_scores from anon, authenticated;
grant select (id, username, reaction_ms, created_at) on public.reaction_scores to anon, authenticated;
grant insert (username, reaction_ms, delete_token) on public.reaction_scores to anon, authenticated;

-- Row Level Security
alter table public.reaction_scores enable row level security;

drop policy if exists "Public read" on public.reaction_scores;
create policy "Public read" on public.reaction_scores
  for select to anon, authenticated using (true);

drop policy if exists "Public insert of valid results" on public.reaction_scores;
create policy "Public insert of valid results" on public.reaction_scores
  for insert to anon, authenticated
  with check (
    username ~ '^[A-Za-z0-9_.-]{3,16}$'
    and reaction_ms between 100 and 2000
  );

-- Flood protection: 1 result per username every 5 s, 30 per minute in total.
create or replace function public.reaction_scores_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('reaction_scores'));
  if exists (select 1 from public.reaction_scores
             where lower(username) = lower(new.username)
               and created_at > now() - interval '5 seconds')
     or (select count(*) from public.reaction_scores
         where created_at > now() - interval '1 minute') >= 30
  then
    raise sqlstate 'PT429' using message = 'Too many results, try again shortly';
  end if;
  return new;
end;
$$;

revoke execute on function public.reaction_scores_rate_limit() from public, anon, authenticated;

drop trigger if exists reaction_scores_rate_limit on public.reaction_scores;
create trigger reaction_scores_rate_limit
  before insert on public.reaction_scores
  for each row execute function public.reaction_scores_rate_limit();

-- Delete a result: only works with the token of whoever published it.
create or replace function public.delete_reaction_score(p_id uuid, p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.reaction_scores where id = p_id and delete_token = p_token;
  return found;
end;
$$;

revoke execute on function public.delete_reaction_score(uuid, uuid) from public;
grant execute on function public.delete_reaction_score(uuid, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
