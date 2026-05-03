drop table if exists public.notifications
cascade;
drop table if exists public.price_history
cascade;
drop table if exists public.portfolio_snapshots
cascade;
drop table if exists public.recommendations
cascade;

create table public.recommendations (
  id bigint generated always as identity primary key,
  symbol text not null,
  current_price numeric,
  entry_price numeric,
  target_price numeric,
  stop_loss numeric,
  confidence numeric,
  action text,
  timeframe text,
  timestamp timestamptz not null default now
()
);

create index recommendations_symbol_idx on public.recommendations(symbol);
create index recommendations_timestamp_idx on public.recommendations(timestamp desc);

create table public.portfolio_snapshots (
  id bigint generated always as identity primary key,
  allocations jsonb,
  expected_return numeric,
  variance numeric,
  sharpe_ratio numeric,
  beta numeric,
  timestamp timestamptz not null default now
()
);

create index portfolio_snapshots_timestamp_idx on public.portfolio_snapshots(timestamp desc);

create table public.price_history (
  id bigint generated always as identity primary key,
  symbol text not null,
  price numeric,
  change_percent numeric,
  volume bigint,
  day_high numeric,
  day_low numeric,
  timestamp timestamptz not null default now
()
);

create index price_history_symbol_idx on public.price_history(symbol);
create index price_history_timestamp_idx on public.price_history(timestamp desc);

create table public.notifications (
  id bigint generated always as identity primary key,
  symbol text,
  type text not null,
  message text not null,
  timestamp timestamptz not null default now
()
);

create index notifications_type_idx on public.notifications(type);
create index notifications_timestamp_idx on public.notifications(timestamp desc);

alter table public.recommendations enable row level security;
alter table public.portfolio_snapshots enable row level security;
alter table public.price_history enable row level security;
alter table public.notifications enable row level security;

drop policy
if exists recommendations_rw_anon on public.recommendations;
create policy recommendations_rw_anon on public.recommendations for all to anon, authenticated using
(true) with check
(true);

drop policy
if exists portfolio_snapshots_rw_anon on public.portfolio_snapshots;
create policy portfolio_snapshots_rw_anon on public.portfolio_snapshots for all to anon, authenticated using
(true) with check
(true);

drop policy
if exists price_history_rw_anon on public.price_history;
create policy price_history_rw_anon on public.price_history for all to anon, authenticated using
(true) with check
(true);

drop policy
if exists notifications_rw_anon on public.notifications;
create policy notifications_rw_anon on public.notifications for all to anon, authenticated using
(true) with check
(true);
