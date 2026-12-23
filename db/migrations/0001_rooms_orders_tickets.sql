-- A room is a private copy of the event. Everything a visitor does lives inside one.
create table rooms (
  id text primary key,
  creator_id text not null,
  created_at timestamptz not null default now(),
  sales_end_at timestamptz not null,
  expires_at timestamptz not null,
  check (sales_end_at < expires_at)
);
create index rooms_by_creator on rooms (creator_id, created_at desc);
create index rooms_by_expiry on rooms (expires_at);

create table orders (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references rooms (id) on delete cascade,
  buyer_id text not null,
  source text not null default 'visitor' check (source in ('visitor', 'simulation')),
  status text not null default 'held' check (
    status in (
      'held', 'awaiting_payment', 'paid', 'expired', 'cancelled', 'refund_pending', 'refunded'
    )
  ),
  amount_cents integer not null check (amount_cents > 0),
  hold_expires_at timestamptz not null,
  checkout_attempt integer not null default 0,
  checkout_started_at timestamptz,
  checkout_session_id text unique,
  checkout_url text,
  payment_id text,
  created_at timestamptz not null default now()
);

-- One open order per buyer, even when two requests arrive at the same time.
create unique index orders_one_open_per_buyer
  on orders (room_id, buyer_id)
  where status in ('held', 'awaiting_payment');
create index orders_by_buyer on orders (room_id, buyer_id, created_at desc);

-- What each order asked for. Kept apart from "seats" because a seat can move on
-- to another order after a hold runs out.
create table order_seats (
  order_id uuid not null references orders (id) on delete cascade,
  seat_id text not null,
  price_cents integer not null check (price_cents > 0),
  primary key (order_id, seat_id)
);

create table seats (
  room_id text not null references rooms (id) on delete cascade,
  seat_id text not null,
  price_cents integer not null check (price_cents > 0),
  status text not null default 'free' check (status in ('free', 'held', 'sold')),
  -- Checked at commit, so deleting a room can remove orders and seats in any order.
  order_id uuid references orders (id) deferrable initially deferred,
  held_until timestamptz,
  primary key (room_id, seat_id),
  check ((status = 'free') = (order_id is null)),
  check ((status = 'held') = (held_until is not null))
);
create index seats_by_order on seats (order_id);

-- The last line of defence. Whatever the code does, a seat has at most one ticket.
create table tickets (
  code text primary key,
  room_id text not null,
  seat_id text not null,
  order_id uuid not null references orders (id) on delete cascade,
  issued_at timestamptz not null default now(),
  constraint tickets_one_per_seat unique (room_id, seat_id),
  foreign key (room_id, seat_id) references seats (room_id, seat_id) on delete cascade
);
create index tickets_by_order on tickets (order_id);
