create table simulation_runs (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references rooms (id) on delete cascade,
  status text not null default 'running' check (status in ('running', 'finished', 'failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  result jsonb
);
create index simulation_runs_by_room on simulation_runs (room_id);

create table simulation_attempts (
  run_id uuid not null references simulation_runs (id) on delete cascade,
  protected boolean not null,
  buyer_no integer not null,
  sold boolean not null,
  duration_ms double precision not null,
  primary key (run_id, protected, buyer_no)
);

-- Sales of the unprotected run. The missing unique key is the mistake on display.
create table naive_tickets (
  run_id uuid not null references simulation_runs (id) on delete cascade,
  seat_id text not null,
  buyer_no integer not null
);
create index naive_tickets_by_seat on naive_tickets (run_id, seat_id);
