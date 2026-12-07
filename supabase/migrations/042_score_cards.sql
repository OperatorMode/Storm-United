-- Score cards: the paper game sheet on the referee's phone. A league's
-- organiser adds referees (paid or volunteer) and gives each game one; the
-- referee opens their private link, ticks who's in, enters the half-time and
-- full-time score and any cards or injuries, and sends it. The organiser sees
-- every card come in, so none get lost and nothing is typed up.
-- Additive only; safe to run before deploying.

create table if not exists referees (
  id         text primary key default gen_random_uuid()::text,
  league_id  text not null references leagues (id) on delete cascade,
  name       text not null,
  phone      text,
  paid       boolean not null default false,
  fee        numeric(8, 2),                 -- per game, for paid referees
  created_at timestamptz not null default now()
);
create index if not exists referees_league_idx on referees (league_id);

-- One card per game (a game is a competition's game id, from any source).
create table if not exists score_cards (
  competition_id text not null references competitions (id) on delete cascade,
  game_id        text not null,
  referee_id     text references referees (id) on delete set null,
  home_in        text[] not null default '{}',  -- players ticked in (names)
  away_in        text[] not null default '{}',
  ht_home        int check (ht_home >= 0),
  ht_away        int check (ht_away >= 0),
  ft_home        int check (ft_home >= 0),
  ft_away        int check (ft_away >= 0),
  notes          text,                          -- cards or injuries
  started_at     timestamptz,                   -- first time anything was filled in
  submitted_at   timestamptz,                   -- sent by the referee (done)
  updated_at     timestamptz not null default now(),
  primary key (competition_id, game_id)
);
create index if not exists score_cards_referee_idx on score_cards (referee_id);

alter table referees    enable row level security;
alter table score_cards enable row level security;
