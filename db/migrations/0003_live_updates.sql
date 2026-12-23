-- Tells every server that is listening which seats changed. It is part of the
-- transaction that changes them, so a change that is undone is never announced.
create function announce_seats() returns trigger language plpgsql as $$
begin
  -- A notice can have up to 8000 bytes, so a big change goes out in parts.
  perform pg_notify('seats', json_build_object(
            'roomId', room_id,
            'seats', json_agg(seat order by seat_id)
          )::text)
     from (
       select changed.room_id, changed.seat_id,
              (row_number() over (partition by changed.room_id order by changed.seat_id) - 1) / 24 as part,
              json_build_object(
                'id', changed.seat_id,
                'status', changed.status,
                'until', floor(extract(epoch from changed.held_until) * 1000),
                'buyer', orders.buyer_id
              ) as seat
         from changed left join orders on orders.id = changed.order_id
     ) as described
    group by room_id, part;
  return null;
end
$$;

create trigger seats_changed
  after update on seats
  referencing new table as changed
  for each statement execute function announce_seats();

-- How long servers kept screens connected on each day. It protects the free plan.
create table live_usage (
  day date primary key,
  seconds integer not null
);
