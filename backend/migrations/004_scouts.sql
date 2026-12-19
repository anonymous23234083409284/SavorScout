-- 004_scouts.sql: the Scouts program (savorscout.net/scouts) and the weekly
-- deals feed. Run it in the Supabase SQL editor. Safe to re-run.
--
-- How it fits together
--   * A scout signs up on /scouts and gets a referral link at once:
--     savorscout.net/campus/<school>?ref=<handle>. Signing up returns a
--     private key; the browser keeps it, and it is shown once as a private
--     dashboard link. Only its hash is stored here.
--   * A landing counts when a real browser opens a page from that link and
--     stays on it for a few seconds (scouts/ref.js calls scout_land). Each
--     browser counts once per scout, the scout's own browsers never count,
--     and one network can add at most 3 a day per scout.
--   * Tiers: 1 Food Scout at signup; 2 at 5 landings (deals feed + Scout
--     card); 3 Campus Food Lead at 25 landings or one verified backlink.
--     A lead's name and club link appear on the campus page and profile
--     only after the owner sets approved = true in the table editor.
--   * Deals: a weekly GitHub Actions job (scripts/deals/crawl.py) checks the
--     website of every restaurant within a mile of each campus and stores
--     the student discounts, BOGOs and specials it finds, word for word,
--     with the page they came from.
--
-- Every table has row level security on and no policies: the public key
-- cannot read or write any of them directly, only call the functions at the
-- bottom that are granted to anon. Scout emails never leave this database.

-- ---------------------------------------------------------------- tables
create table if not exists public.scout_config (k text primary key, v text not null);
insert into public.scout_config (k, v)
  values ('salt', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
  on conflict (k) do nothing;

create table if not exists public.scouts (
  id bigint generated always as identity primary key,
  handle text not null unique,
  name text not null,
  email text not null,
  campus text not null,
  club_name text,
  club_url text,
  key_hash text not null,
  ip_hash text,
  referred_by bigint references public.scouts(id) on delete set null,
  approved boolean not null default false,  -- owner checked this Campus Food Lead; shows them publicly
  banned boolean not null default false,
  lead_since timestamptz,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  seen_deals_at timestamptz
);
create unique index if not exists scouts_email_lower on public.scouts (lower(email));
create index if not exists scouts_campus on public.scouts (campus);
create index if not exists scouts_ip on public.scouts (ip_hash, created_at);

-- Browsers that belong to a scout. Their visits never count as landings.
create table if not exists public.scout_visitors (
  scout_id bigint not null references public.scouts(id) on delete cascade,
  visitor text not null,
  created_at timestamptz not null default now(),
  primary key (scout_id, visitor)
);

create table if not exists public.scout_landings (
  id bigint generated always as identity primary key,
  scout_id bigint not null references public.scouts(id) on delete cascade,
  visitor text not null,
  ip_hash text,
  path text,
  created_at timestamptz not null default now(),
  unique (scout_id, visitor)
);
create index if not exists scout_landings_ip on public.scout_landings (ip_hash, created_at);

create table if not exists public.scout_backlinks (
  id bigint generated always as identity primary key,
  scout_id bigint not null references public.scouts(id) on delete cascade,
  url text not null,
  status text not null default 'pending' check (status in ('pending', 'verified', 'failed')),
  note text,
  tries int not null default 0,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (scout_id, url)
);

-- One row per restaurant website near a campus (scripts/data/deal-sources.json).
create table if not exists public.deal_sources (
  domain text primary key,
  url text not null,
  name text,
  campuses text[] not null default '{}',
  pages jsonb not null default '{}'::jsonb,  -- {page url: [etag, last-modified]} for conditional requests
  status int,
  checked_at timestamptz,
  fails int not null default 0,
  blocked boolean not null default false  -- robots.txt says no, or the restaurant asked us to stop
);
create index if not exists deal_sources_campuses on public.deal_sources using gin (campuses);

create table if not exists public.deals (
  id bigint generated always as identity primary key,
  domain text not null references public.deal_sources(domain) on delete cascade,
  text text not null,            -- the restaurant's own words
  kind text not null,            -- student, bogo, free, off, special
  source_url text not null,      -- the page it was found on
  text_hash text not null,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  active boolean not null default true,
  unique (domain, text_hash)
);
create index if not exists deals_live on public.deals (domain) where active;

create table if not exists public.deal_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  stats jsonb
);

do $$
declare t text;
begin
  foreach t in array array['scout_config', 'scouts', 'scout_visitors', 'scout_landings', 'scout_backlinks',
                           'deal_sources', 'deals', 'deal_runs'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on public.%I from anon, authenticated', t);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- helpers
-- Hashed caller IP (never stored in the clear), from the headers PostgREST passes on.
create or replace function public.scout_ip_hash() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select encode(sha256(convert_to((select v from scout_config where k = 'salt') || coalesce(
    nullif(h->>'cf-connecting-ip', ''), nullif(h->>'x-real-ip', ''),
    nullif(trim(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)), ''), 'unknown'), 'UTF8')), 'hex')
  from (select coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json as h) x
$$;

create or replace function public.scout_user_agent() returns text
language sql stable set search_path = public, pg_temp as $$
  select coalesce(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json->>'user-agent', '')
$$;

create or replace function public.scout_key_hash(p_key text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex')
$$;

-- The scout a handle + private key belong to, or null.
create or replace function public.scout_auth_id(p_handle text, p_key text) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select id from scouts
  where handle = lower(trim(coalesce(p_handle, ''))) and key_hash = scout_key_hash(p_key) and not banned
    and coalesce(char_length(p_key), 0) >= 32
$$;

create or replace function public.scout_landing_count(p_id bigint) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::int from scout_landings where scout_id = p_id
$$;

create or replace function public.scout_tier(p_id bigint) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when scout_landing_count(p_id) >= 25
      or exists (select 1 from scout_backlinks where scout_id = p_id and status = 'verified') then 3
    when scout_landing_count(p_id) >= 5 then 2
    else 1 end
$$;

-- A link a scout gives us (club page, or a page that links to SavorScout).
-- Returns the cleaned https URL, or null if it is not acceptable.
create or replace function public.scout_clean_url(p_url text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare u text := trim(coalesce(p_url, ''));
begin
  if u = '' then return null; end if;
  if u !~* '^https?://' then u := 'https://' || u; end if;
  if char_length(u) > 300 or u ~ '[\s<>"''`]'
     or u !~* '^https?://([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(:[0-9]{2,5})?(/[^\s]*)?$' then
    return null;
  end if;
  if u ~* '^https?://([a-z0-9-]+\.)*savorscout\.' then return null; end if;
  return u;
end $$;

create or replace function public.scout_clean_text(p text, p_max int) returns text
language sql immutable set search_path = public, pg_temp as $$
  select nullif(left(trim(regexp_replace(coalesce(p, ''), '[[:cntrl:]\s]+', ' ', 'g')), p_max), '')
$$;

-- ---------------------------------------------------------------- public functions
-- Sign up. Returns {ok, handle, key, campus} or {error: code}.
create or replace function public.scout_signup(
  p_handle text, p_name text, p_email text, p_campus text,
  p_club_name text default null, p_club_url text default null,
  p_visitor text default null, p_ref text default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  h text := lower(trim(coalesce(p_handle, '')));
  n text := scout_clean_text(p_name, 61);
  e text := lower(trim(coalesce(p_email, '')));
  c text := lower(trim(coalesce(p_campus, '')));
  cn text := scout_clean_text(p_club_name, 61);
  cu text := scout_clean_url(p_club_url);
  ip text := scout_ip_hash();
  k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  ref_id bigint;
  new_id bigint;
begin
  if h !~ '^[a-z0-9][a-z0-9_]{2,23}$' then return jsonb_build_object('error', 'handle'); end if;
  if h = any (array['admin', 'administrator', 'root', 'api', 'www', 'mail', 'email', 'help', 'support', 'team', 'staff',
                    'mod', 'mods', 'moderator', 'owner', 'official', 'scout', 'scouts', 'campus', 'campuses', 'embed',
                    'card', 'cards', 'data', 'null', 'undefined', 'about', 'privacy', 'terms', 'login', 'signup', 'join',
                    'dashboard', 'profile', 'index', 'ref', 'bot', 'deals', 'everyone', 'here', 'test', 'system'])
     or h ~ 'savorscout|savor_scout' then
    return jsonb_build_object('error', 'handle_reserved');
  end if;
  if n is null or char_length(n) > 60 or n ~ '[<>]' or n ~* '(https?:|www\.|\.(com|net|org|io|gg|co)\M)' then
    return jsonb_build_object('error', 'name');
  end if;
  if char_length(e) > 254 or e !~ '^[^@[:space:]<>]+@[^@[:space:]<>]+\.[a-z]{2,}$' then
    return jsonb_build_object('error', 'email');
  end if;
  if c !~ '^[a-z0-9-]{3,90}$' then return jsonb_build_object('error', 'campus'); end if;
  if cn is not null and (char_length(cn) > 60 or cn ~ '[<>]') then return jsonb_build_object('error', 'club_name'); end if;
  if coalesce(trim(p_club_url), '') <> '' and cu is null then return jsonb_build_object('error', 'club_url'); end if;
  if (select count(*) from scouts where ip_hash = ip and created_at > now() - interval '1 day') >= 5 then
    return jsonb_build_object('error', 'slow_down');
  end if;
  if exists (select 1 from scouts where handle = h) then return jsonb_build_object('error', 'handle_taken'); end if;
  if exists (select 1 from scouts where lower(email) = e) then return jsonb_build_object('error', 'email_taken'); end if;
  if coalesce(p_ref, '') ~ '^[A-Za-z0-9_]{3,24}$' then
    select id into ref_id from scouts where handle = lower(p_ref) and not banned;
  end if;
  insert into scouts (handle, name, email, campus, club_name, club_url, key_hash, ip_hash, referred_by)
    values (h, n, e, c, cn, cu, scout_key_hash(k), ip, ref_id)
    returning id into new_id;
  if coalesce(p_visitor, '') ~ '^[A-Za-z0-9-]{16,64}$' then
    insert into scout_visitors (scout_id, visitor) values (new_id, p_visitor) on conflict do nothing;
  end if;
  return jsonb_build_object('ok', true, 'handle', h, 'key', k, 'campus', c);
exception when unique_violation then
  return jsonb_build_object('error', 'handle_taken');
end $$;

-- A visit from a scout's link. Called by the page after a few seconds on it.
create or replace function public.scout_land(p_handle text, p_visitor text, p_path text default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  sid bigint;
  ip text := scout_ip_hash();
  ua text := scout_user_agent();
  added int;
begin
  if coalesce(p_visitor, '') !~ '^[A-Za-z0-9-]{16,64}$' then return jsonb_build_object('ok', false); end if;
  select id into sid from scouts where handle = lower(trim(coalesce(p_handle, ''))) and not banned;
  if sid is null then return jsonb_build_object('ok', false); end if;
  if ua = '' or ua !~* 'mozilla' or ua ~* '(bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|python|curl|wget|'
                               'httpclient|java/|go-http|node-fetch|axios|okhttp|phantom|selenium|puppeteer|electron)' then
    return jsonb_build_object('ok', false);
  end if;
  if exists (select 1 from scout_visitors where scout_id = sid and visitor = p_visitor) then
    return jsonb_build_object('ok', true, 'counted', false);
  end if;
  if (select count(*) from scout_landings where scout_id = sid and ip_hash = ip and created_at > now() - interval '1 day') >= 3
     or (select count(*) from scout_landings where ip_hash = ip and created_at > now() - interval '1 hour') >= 30 then
    return jsonb_build_object('ok', true, 'counted', false);
  end if;
  insert into scout_landings (scout_id, visitor, ip_hash, path)
    values (sid, p_visitor, ip, left(coalesce(p_path, ''), 200))
    on conflict (scout_id, visitor) do nothing;
  get diagnostics added = row_count;
  return jsonb_build_object('ok', true, 'counted', added > 0);
end $$;

-- Everything the dashboard shows. Also remembers this browser as the scout's own.
create or replace function public.scout_me(p_handle text, p_key text, p_visitor text default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s scouts;
  n int; wk int; t int; lead boolean; first_run timestamptz;
begin
  select * into s from scouts where id = scout_auth_id(p_handle, p_key);
  if s.id is null then return jsonb_build_object('error', 'auth'); end if;
  if coalesce(p_visitor, '') ~ '^[A-Za-z0-9-]{16,64}$' then
    insert into scout_visitors (scout_id, visitor) values (s.id, p_visitor) on conflict do nothing;
  end if;
  select count(*), count(*) filter (where created_at > now() - interval '7 days') into n, wk
    from scout_landings where scout_id = s.id;
  t := scout_tier(s.id);
  if t = 3 and s.lead_since is null then
    update scouts set lead_since = now() where id = s.id returning lead_since into s.lead_since;
  end if;
  update scouts set last_seen = now() where id = s.id;
  lead := t = 3;
  select min(first_seen) into first_run from deals;
  return jsonb_build_object(
    'handle', s.handle, 'name', s.name, 'campus', s.campus, 'club_name', s.club_name, 'club_url', s.club_url,
    'tier', t, 'landings', n, 'week', wk, 'approved', s.approved, 'lead_since', s.lead_since,
    'recruits', (select count(*) from scouts where referred_by = s.id),
    'campus_scouts', (select count(*) from scouts where campus = s.campus and not banned),
    'backlinks', coalesce((select jsonb_agg(jsonb_build_object('url', b.url, 'status', b.status, 'checked', b.checked_at, 'note', b.note)
                                            order by b.created_at desc)
                           from scout_backlinks b where b.scout_id = s.id), '[]'::jsonb),
    'new_deals', case when t < 2 then 0 else (
      select count(*) from deals d join deal_sources ds on ds.domain = d.domain
      where d.active and d.last_seen > now() - interval '10 days' and not ds.blocked and s.campus = any (ds.campuses)
        and d.first_seen > coalesce(s.seen_deals_at, '-infinity'::timestamptz)
        and (lead or d.first_seen <= now() - interval '2 days' or d.first_seen < first_run + interval '1 day')) end);
end $$;

-- Change the club or group link. A Campus Food Lead's new link is shown only
-- after the owner looks at it again.
create or replace function public.scout_update(p_handle text, p_key text, p_club_name text default null, p_club_url text default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  sid bigint := scout_auth_id(p_handle, p_key);
  cn text := scout_clean_text(p_club_name, 61);
  cu text := scout_clean_url(p_club_url);
  old scouts;
begin
  if sid is null then return jsonb_build_object('error', 'auth'); end if;
  if cn is not null and (char_length(cn) > 60 or cn ~ '[<>]') then return jsonb_build_object('error', 'club_name'); end if;
  if coalesce(trim(p_club_url), '') <> '' and cu is null then return jsonb_build_object('error', 'club_url'); end if;
  select * into old from scouts where id = sid;
  update scouts set club_name = cn, club_url = cu,
    approved = approved and coalesce(cu, '') = coalesce(old.club_url, '') and coalesce(cn, '') = coalesce(old.club_name, '')
    where id = sid;
  return jsonb_build_object('ok', true, 'approved', (select approved from scouts where id = sid));
end $$;

-- Delete a scout and everything recorded about them (landings, links).
create or replace function public.scout_delete(p_handle text, p_key text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare sid bigint := scout_auth_id(p_handle, p_key);
begin
  if sid is null then return jsonb_build_object('error', 'auth'); end if;
  update scouts set referred_by = null where referred_by = sid;
  delete from scouts where id = sid;
  return jsonb_build_object('ok', true);
end $$;

-- Submit a page that links to SavorScout (campus paper, newsletter, club site).
-- scripts/scouts/backlinks.py checks pending ones every day.
create or replace function public.scout_add_backlink(p_handle text, p_key text, p_url text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  sid bigint := scout_auth_id(p_handle, p_key);
  u text := scout_clean_url(p_url);
begin
  if sid is null then return jsonb_build_object('error', 'auth'); end if;
  if u is null or u ~* '^https?://([a-z0-9-]+\.)*(instagram|facebook|fb|tiktok|twitter|x|snapchat|discord|discord\.gg|'
                        'youtube|youtu|reddit|bit|t|tinyurl|linkedin|pinterest|threads)\.[a-z]+(/|$)' then
    return jsonb_build_object('error', 'url');
  end if;
  if (select count(*) from scout_backlinks where scout_id = sid and status = 'pending') >= 5
     or (select count(*) from scout_backlinks where scout_id = sid) >= 20 then
    return jsonb_build_object('error', 'too_many');
  end if;
  insert into scout_backlinks (scout_id, url) values (sid, u) on conflict (scout_id, url) do nothing;
  return jsonb_build_object('ok', true, 'url', u);
end $$;

-- The deals feed: Tier 2 and up. Campus Food Leads see new deals two days
-- before everyone else (except the very first week's batch).
create or replace function public.scout_deals(p_handle text, p_key text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s scouts;
  t int; lead boolean; first_run timestamptz; prev timestamptz; rows jsonb;
begin
  select * into s from scouts where id = scout_auth_id(p_handle, p_key);
  if s.id is null then return jsonb_build_object('error', 'auth'); end if;
  t := scout_tier(s.id);
  if t < 2 then return jsonb_build_object('error', 'locked', 'need', 5 - scout_landing_count(s.id)); end if;
  lead := t = 3;
  select min(first_seen) into first_run from deals;
  prev := s.seen_deals_at;
  select coalesce(jsonb_agg(x order by x->>'rank', x->>'first_seen' desc), '[]'::jsonb) into rows from (
    select jsonb_build_object('place', ds.name, 'text', d.text, 'kind', d.kind, 'url', d.source_url,
                              'first_seen', d.first_seen, 'checked', d.last_seen,
                              'new', d.first_seen > coalesce(prev, '-infinity'::timestamptz),
                              'rank', case d.kind when 'student' then 1 when 'bogo' then 2 when 'free' then 3 else 4 end) as x
    from deals d join deal_sources ds on ds.domain = d.domain
    where d.active and d.last_seen > now() - interval '10 days' and not ds.blocked and s.campus = any (ds.campuses)
      and (lead or d.first_seen <= now() - interval '2 days' or d.first_seen < first_run + interval '1 day')
    order by case d.kind when 'student' then 1 when 'bogo' then 2 when 'free' then 3 else 4 end, d.first_seen desc
    limit 60) q;
  update scouts set seen_deals_at = now() where id = s.id;
  return jsonb_build_object('tier', t, 'deals', rows, 'since', prev);
end $$;

-- Public: how many deals are live near a campus, by kind (the locked teaser).
create or replace function public.deals_teaser(p_campus text)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('count', coalesce(sum(c), 0), 'kinds', coalesce(jsonb_object_agg(kind, c), '{}'::jsonb),
                            'checked', (select max(finished_at) from deal_runs))
  from (select d.kind, count(*) as c from deals d join deal_sources ds on ds.domain = d.domain
        where d.active and d.last_seen > now() - interval '10 days' and not ds.blocked
          and lower(coalesce(p_campus, '')) = any (ds.campuses)
        group by d.kind) k
$$;

-- Public profile: only verified Campus Food Leads.
create or replace function public.scout_public(p_handle text)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare s scouts;
begin
  select * into s from scouts where handle = lower(trim(coalesce(p_handle, ''))) and not banned;
  if s.id is null then return jsonb_build_object('found', false); end if;
  if not s.approved or scout_tier(s.id) < 3 then return jsonb_build_object('found', true, 'verified', false); end if;
  return jsonb_build_object('found', true, 'verified', true, 'handle', s.handle, 'name', s.name, 'campus', s.campus,
    'club_name', s.club_name, 'club_url', s.club_url, 'lead_since', s.lead_since,
    'landings', scout_landing_count(s.id),
    'backlinks', (select count(*) from scout_backlinks where scout_id = s.id and status = 'verified'));
end $$;

-- Public: the verified Campus Food Leads of a campus, for its page header.
create or replace function public.campus_leads(p_campus text)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('handle', handle, 'name', name, 'club_name', club_name, 'club_url', club_url)
                            order by lead_since nulls last, id), '[]'::jsonb)
  from (select * from scouts
        where campus = lower(coalesce(p_campus, '')) and approved and not banned and scout_tier(id) = 3
        order by lead_since nulls last, id limit 3) s
$$;

-- ---------------------------------------------------------------- jobs (service role only)
create or replace function public.deals_run_start() returns bigint
language sql volatile security definer set search_path = public, pg_temp as $$
  insert into deal_runs default values returning id
$$;

-- What the crawler remembers between weeks, per site.
create or replace function public.deals_state() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(domain, jsonb_build_object('p', pages, 'b', blocked)), '{}'::jsonb)
  from deal_sources where pages <> '{}'::jsonb or blocked
$$;

-- One batch of crawled sites:
-- [{d: domain, u: url, n: name, c: [campus slugs], st: http status of the home page,
--   p: {page url: [etag, last-modified]}, b: robots.txt says no,
--   same: [page urls unchanged since last week], deals: [{t: text, k: kind, u: page url}] from pages fetched fresh}]
create or replace function public.deals_ingest(p_run bigint, p_sites jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  site jsonb; deal jsonb; started timestamptz; ok boolean; added int := 0;
begin
  select started_at into started from deal_runs where id = p_run;
  if started is null then raise exception 'unknown run %', p_run; end if;
  for site in select * from jsonb_array_elements(p_sites) loop
    ok := coalesce((site->>'st')::int, 0) between 200 and 399;
    insert into deal_sources as x (domain, url, name, campuses, pages, status, checked_at, fails, blocked)
    values (site->>'d', site->>'u', site->>'n',
            coalesce(array(select jsonb_array_elements_text(site->'c')), '{}'),
            case when ok and jsonb_typeof(site->'p') = 'object' then site->'p' else '{}'::jsonb end,
            (site->>'st')::int, now(), case when ok then 0 else 1 end, coalesce((site->>'b')::boolean, false))
    on conflict (domain) do update set
      url = excluded.url, name = excluded.name, campuses = excluded.campuses,
      pages = case when ok then excluded.pages else x.pages end,
      status = excluded.status, checked_at = now(),
      fails = case when ok then 0 else x.fails + 1 end,
      blocked = excluded.blocked;
    if coalesce((site->>'b')::boolean, false) then
      update deals set active = false where domain = site->>'d' and active;
    elsif ok then
      update deals set last_seen = now() where domain = site->>'d' and active
        and source_url in (select jsonb_array_elements_text(coalesce(site->'same', '[]'::jsonb)));
      for deal in select * from jsonb_array_elements(case when jsonb_typeof(site->'deals') = 'array' then site->'deals' else '[]'::jsonb end) loop
        insert into deals (domain, text, kind, source_url, text_hash)
        values (site->>'d', left(deal->>'t', 300), deal->>'k', left(deal->>'u', 500), scout_key_hash(lower(deal->>'t')))
        on conflict (domain, text_hash) do update set
          last_seen = now(), active = true, kind = excluded.kind, source_url = excluded.source_url;
      end loop;
      added := added + coalesce((select count(*) from deals where domain = site->>'d' and first_seen >= started), 0)::int;
      update deals set active = false where domain = site->>'d' and active and last_seen < started;
    end if;
  end loop;
  return jsonb_build_object('sites', jsonb_array_length(p_sites), 'new_deals', added);
end $$;

create or replace function public.deals_run_finish(p_run bigint, p_stats jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare started timestamptz;
begin
  select started_at into started from deal_runs where id = p_run;
  update deal_runs set finished_at = now(),
    stats = coalesce(p_stats, '{}'::jsonb) || jsonb_build_object(
      'deals_live', (select count(*) from deals where active and last_seen > now() - interval '10 days'),
      'deals_new', (select count(*) from deals where first_seen >= started))
    where id = p_run;
  -- Sites no longer in the list (closed, or moved past a mile) stop after a week.
  delete from deal_sources where checked_at < started - interval '8 days';
  update deals set active = false where active and last_seen < now() - interval '21 days';
  return (select stats from deal_runs where id = p_run);
end $$;

create or replace function public.backlinks_due() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'url', url)), '[]'::jsonb) from (
    select id, url from scout_backlinks
    where (status = 'pending' and tries < 5)
       or (status = 'verified' and checked_at < now() - interval '30 days')
    order by created_at limit 300) b
$$;

create or replace function public.backlink_result(p_id bigint, p_ok boolean, p_note text default null) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
  update scout_backlinks set
    status = case when p_ok then 'verified' when tries + 1 >= 5 then 'failed' else 'pending' end,
    tries = case when p_ok then 0 else tries + 1 end,
    note = left(p_note, 300), checked_at = now()
  where id = p_id
$$;

-- ---------------------------------------------------------------- who may call what
do $$
declare f text;
begin
  -- Supabase grants new functions to everyone by default; take that back first.
  foreach f in array array[
    'scout_ip_hash()', 'scout_user_agent()', 'scout_key_hash(text)', 'scout_auth_id(text, text)',
    'scout_landing_count(bigint)', 'scout_tier(bigint)', 'scout_clean_url(text)', 'scout_clean_text(text, int)',
    'scout_signup(text, text, text, text, text, text, text, text)', 'scout_land(text, text, text)',
    'scout_me(text, text, text)', 'scout_update(text, text, text, text)', 'scout_add_backlink(text, text, text)',
    'scout_delete(text, text)', 'scout_deals(text, text)', 'deals_teaser(text)', 'scout_public(text)', 'campus_leads(text)',
    'deals_run_start()', 'deals_state()', 'deals_ingest(bigint, jsonb)', 'deals_run_finish(bigint, jsonb)',
    'backlinks_due()', 'backlink_result(bigint, boolean, text)'] loop
    execute format('revoke all on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function public.%s from anon, authenticated', f);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    foreach f in array array[
      'scout_signup(text, text, text, text, text, text, text, text)', 'scout_land(text, text, text)',
      'scout_me(text, text, text)', 'scout_update(text, text, text, text)', 'scout_add_backlink(text, text, text)',
      'scout_delete(text, text)', 'scout_deals(text, text)', 'deals_teaser(text)', 'scout_public(text)', 'campus_leads(text)'] loop
      execute format('grant execute on function public.%s to anon, authenticated', f);
    end loop;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    foreach f in array array[
      'deals_run_start()', 'deals_state()', 'deals_ingest(bigint, jsonb)', 'deals_run_finish(bigint, jsonb)',
      'backlinks_due()', 'backlink_result(bigint, boolean, text)'] loop
      execute format('grant execute on function public.%s to service_role', f);
    end loop;
  end if;
end $$;
