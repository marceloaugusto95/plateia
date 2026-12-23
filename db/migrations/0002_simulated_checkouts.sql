-- Payment pages of the simulated mode, used when there is no Stripe key.
create table simulated_checkouts (
  id text primary key,
  order_id uuid not null references orders (id) on delete cascade,
  attempt integer not null,
  status text not null default 'open' check (status in ('open', 'paid', 'expired', 'refunded')),
  expires_at timestamptz not null,
  unique (order_id, attempt)
);
