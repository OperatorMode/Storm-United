-- One-day events: entries. A team (with its players) or a volunteer (referee,
-- first aid, canteen...) for an event, from the public registration form, typed
-- in by the organiser, or imported from a Google Sheet. The organiser accepts a
-- team into a division (it joins the draw) and a volunteer referee onto the
-- referee roster. Additive only; safe to run before deploying.

alter table leagues add column if not exists registration_open boolean not null default false;
alter table leagues add column if not exists registration_note text;

create table if not exists entries (
  id             text primary key default gen_random_uuid()::text,
  league_id      text not null references leagues (id) on delete cascade,
  kind           text not null check (kind in ('team', 'volunteer')),
  competition_id text references competitions (id) on delete set null, -- the division (teams)
  name           text not null,                 -- team name, or the volunteer's name
  contact_name   text,                          -- teams: manager or coach
  email          text,
  phone          text,
  players        text[] not null default '{}',  -- teams: player names
  role           text,                          -- volunteers: referee, first aid...
  notes          text,
  status         text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  source         text not null default 'form' check (source in ('form', 'manual', 'sheet')),
  referee_id     text references referees (id) on delete set null, -- a volunteer referee, once on the roster
  created_at     timestamptz not null default now()
);
create index if not exists entries_league_idx on entries (league_id);

alter table entries enable row level security;
