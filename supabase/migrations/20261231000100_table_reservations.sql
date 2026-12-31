create table if not exists public.restaurant_tables (
  id uuid primary key default gen_random_uuid(),
  table_number text not null unique
    check (table_number ~ '^TABLE-[A-Z0-9-]{1,24}$'),
  capacity integer not null check (capacity between 1 and 40),
  status text not null default 'available'
    check (status in ('available', 'reserved', 'occupied', 'cleaning')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.restaurant_tables (table_number, capacity)
select
  'TABLE-' || lpad(table_number::text, 2, '0'),
  case when table_number <= 4 then 2 else 4 end
from generate_series(1, 8) as table_seed(table_number)
on conflict (table_number) do nothing;

alter table public.orders
  drop constraint if exists orders_table_id_check;
alter table public.orders
  drop constraint if exists orders_table_id_format_check;
alter table public.orders
  add constraint orders_table_id_format_check
  check (table_id ~ '^TABLE-[A-Z0-9-]{1,24}$');

create table if not exists public.table_reservations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  table_id uuid not null references public.restaurant_tables (id) on delete restrict,
  customer_id uuid not null references auth.users (id) on delete restrict,
  customer_name text not null check (length(btrim(customer_name)) between 2 and 120),
  guest_count integer not null check (guest_count between 1 and 40),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'confirmed'
    check (status in ('confirmed', 'checked_in', 'completed', 'cancelled', 'no_show')),
  checked_in_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (customer_id, request_id)
);

create table if not exists public.table_sessions (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.restaurant_tables (id) on delete restrict,
  reservation_id uuid references public.table_reservations (id) on delete restrict,
  customer_id uuid not null references auth.users (id) on delete restrict,
  customer_name text not null check (length(btrim(customer_name)) between 2 and 120),
  guest_count integer not null check (guest_count between 1 and 40),
  opened_at timestamptz not null default now(),
  scheduled_end_at timestamptz not null,
  closed_at timestamptz,
  check (scheduled_end_at > opened_at),
  check (closed_at is null or closed_at >= opened_at)
);

create unique index if not exists table_sessions_one_open_per_table_idx
  on public.table_sessions (table_id) where closed_at is null;
create index if not exists table_reservations_table_window_idx
  on public.table_reservations (table_id, starts_at, ends_at)
  where status in ('confirmed', 'checked_in');
create index if not exists table_reservations_customer_created_idx
  on public.table_reservations (customer_id, starts_at desc);
create index if not exists table_sessions_customer_open_idx
  on public.table_sessions (customer_id, opened_at desc)
  where closed_at is null;

alter table public.orders
  add column if not exists table_session_id uuid
  references public.table_sessions (id) on delete set null;
create index if not exists orders_table_session_idx
  on public.orders (table_session_id);

alter table public.restaurant_tables enable row level security;
alter table public.table_reservations enable row level security;
alter table public.table_sessions enable row level security;

drop policy if exists "Authenticated users can read restaurant tables" on public.restaurant_tables;
create policy "Authenticated users can read restaurant tables"
  on public.restaurant_tables for select to authenticated
  using (true);

drop policy if exists "Customers and staff can read permitted table reservations" on public.table_reservations;
create policy "Customers and staff can read permitted table reservations"
  on public.table_reservations for select to authenticated
  using (
    (customer_id = (select auth.uid()) and public.is_active_restaurant_customer(customer_id))
    or public.is_restaurant_staff()
  );

drop policy if exists "Customers and staff can read permitted table sessions" on public.table_sessions;
create policy "Customers and staff can read permitted table sessions"
  on public.table_sessions for select to authenticated
  using (
    (customer_id = (select auth.uid()) and public.is_active_restaurant_customer(customer_id))
    or public.is_restaurant_staff()
  );

grant select on public.restaurant_tables, public.table_reservations, public.table_sessions to authenticated;

create or replace function public.get_available_restaurant_tables(
  p_starts_at timestamptz,
  p_guest_count integer,
  p_duration_minutes integer default 90
)
returns table (
  table_id uuid,
  table_number text,
  capacity integer,
  status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in is required to check table availability.' using errcode = '28000';
  end if;
  if p_starts_at is null or p_guest_count is null or p_duration_minutes is null
    or p_starts_at <= now()
    or p_starts_at > now() + interval '180 days'
    or p_guest_count not between 1 and 40
    or p_duration_minutes not between 30 and 240
  then
    raise exception 'Choose a future time, 1–40 guests, and a duration between 30 and 240 minutes.'
      using errcode = '22023';
  end if;

  return query
    select table_row.id, table_row.table_number, table_row.capacity, table_row.status
    from public.restaurant_tables table_row
    where table_row.capacity >= p_guest_count
      and table_row.status <> 'cleaning'
      and not exists (
        select 1
        from public.table_reservations reservation
        where reservation.table_id = table_row.id
          and reservation.status in ('confirmed', 'checked_in')
          and reservation.starts_at < p_starts_at + make_interval(mins => p_duration_minutes)
          and reservation.ends_at > p_starts_at
      )
      and not exists (
        select 1
        from public.table_sessions session_row
        where session_row.table_id = table_row.id
          and session_row.closed_at is null
          and session_row.opened_at < p_starts_at + make_interval(mins => p_duration_minutes)
          and session_row.scheduled_end_at > p_starts_at
      )
    order by table_row.capacity, table_row.table_number;
end;
$$;

create or replace function public.create_table_reservation(
  p_table_id uuid,
  p_starts_at timestamptz,
  p_guest_count integer,
  p_customer_name text,
  p_request_id uuid,
  p_duration_minutes integer default 90
)
returns public.table_reservations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := auth.uid();
  v_role text := public.get_restaurant_staff_role();
  v_table public.restaurant_tables%rowtype;
  v_reservation public.table_reservations%rowtype;
  v_ends_at timestamptz;
begin
  if v_customer_id is null or v_role is not null then
    raise exception 'Customer sign-in is required to make a reservation.' using errcode = '42501';
  end if;
  if not public.is_active_restaurant_customer(v_customer_id) then
    raise exception 'This customer account is inactive.' using errcode = '42501';
  end if;
  if p_request_id is null or p_starts_at is null
    or p_guest_count is null or p_duration_minutes is null
    or p_starts_at <= now()
    or p_starts_at > now() + interval '180 days'
    or p_guest_count not between 1 and 40
    or p_duration_minutes not between 30 and 240
    or length(btrim(coalesce(p_customer_name, ''))) not between 2 and 120
    or coalesce(p_customer_name, '') ~ '[[:cntrl:]]'
  then
    raise exception 'Enter a valid name, guest count, future time, duration, and request ID.'
      using errcode = '22023';
  end if;
  v_ends_at := p_starts_at + make_interval(mins => p_duration_minutes);

  select reservation.* into v_reservation
  from public.table_reservations reservation
  where reservation.customer_id = v_customer_id
    and reservation.request_id = p_request_id;
  if found then
    if v_reservation.table_id <> p_table_id
      or v_reservation.starts_at <> p_starts_at
      or v_reservation.guest_count <> p_guest_count
      or v_reservation.customer_name <> btrim(p_customer_name)
    then
      raise exception 'This reservation request ID was already used for different details.'
        using errcode = '22023';
    end if;
    return v_reservation;
  end if;

  select table_row.* into v_table
  from public.restaurant_tables table_row
  where table_row.id = p_table_id
  for update;
  if not found then
    raise exception 'The selected table is not available.' using errcode = 'P0002';
  end if;
  if v_table.status = 'cleaning' or v_table.capacity < p_guest_count then
    raise exception 'The selected table is not available for this party size.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.table_reservations reservation
    where reservation.table_id = p_table_id
      and reservation.status in ('confirmed', 'checked_in')
      and reservation.starts_at < v_ends_at
      and reservation.ends_at > p_starts_at
  ) or exists (
    select 1 from public.table_sessions session_row
    where session_row.table_id = p_table_id
      and session_row.closed_at is null
      and session_row.opened_at < v_ends_at
      and session_row.scheduled_end_at > p_starts_at
  ) then
    raise exception 'That table has just been reserved for the selected time. Choose another available table.'
      using errcode = '23P01';
  end if;

  insert into public.table_reservations (
    request_id, table_id, customer_id, customer_name, guest_count, starts_at, ends_at
  )
  values (
    p_request_id, p_table_id, v_customer_id, btrim(p_customer_name),
    p_guest_count, p_starts_at, v_ends_at
  )
  returning * into v_reservation;

  update public.restaurant_tables
  set status = case
        when exists (
          select 1 from public.table_sessions session_row
          where session_row.table_id = public.restaurant_tables.id
            and session_row.closed_at is null
        ) then 'occupied'
        else 'reserved'
      end,
      updated_at = now()
  where id = p_table_id and status <> 'cleaning';
  return v_reservation;
end;
$$;

create or replace function public.cancel_table_reservation(p_reservation_id uuid)
returns public.table_reservations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := auth.uid();
  v_role text := public.get_restaurant_staff_role();
  v_reservation public.table_reservations%rowtype;
begin
  if v_customer_id is null then
    raise exception 'Sign in is required to cancel a reservation.' using errcode = '28000';
  end if;
  select reservation.* into v_reservation
  from public.table_reservations reservation
  where reservation.id = p_reservation_id
  for update;
  if not found then
    raise exception 'Reservation not found.' using errcode = 'P0002';
  end if;
  if v_reservation.customer_id <> v_customer_id
    and coalesce(v_role, '') not in ('admin', 'reception')
  then
    raise exception 'You cannot cancel this reservation.' using errcode = '42501';
  end if;
  if v_reservation.customer_id = v_customer_id
    and not public.is_active_restaurant_customer(v_customer_id)
  then
    raise exception 'This customer account is inactive.' using errcode = '42501';
  end if;
  if v_reservation.customer_id = v_customer_id and v_reservation.starts_at <= now() then
    raise exception 'Customers can only cancel a reservation before its start time.'
      using errcode = '22023';
  end if;
  if v_reservation.status = 'cancelled' then
    return v_reservation;
  end if;
  if v_reservation.status <> 'confirmed' then
    raise exception 'Only confirmed reservations can be cancelled.' using errcode = '22023';
  end if;

  update public.table_reservations
  set status = 'cancelled', cancelled_at = now(), updated_at = now()
  where id = p_reservation_id
  returning * into v_reservation;

  update public.restaurant_tables table_row
  set status = case
        when table_row.status = 'cleaning' then 'cleaning'
        when exists (
          select 1 from public.table_sessions session_row
          where session_row.table_id = table_row.id and session_row.closed_at is null
        ) then 'occupied'
        when exists (
          select 1 from public.table_reservations reservation
          where reservation.table_id = table_row.id
            and reservation.status = 'confirmed'
            and reservation.ends_at > now()
        ) then 'reserved'
        else 'available'
      end,
      updated_at = now()
  where table_row.id = v_reservation.table_id;
  return v_reservation;
end;
$$;

create or replace function public.assign_table_reservation(
  p_reservation_id uuid,
  p_table_id uuid
)
returns public.table_reservations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.get_restaurant_staff_role();
  v_reservation public.table_reservations%rowtype;
  v_table public.restaurant_tables%rowtype;
  v_old_table_id uuid;
begin
  if coalesce(v_role, '') not in ('admin', 'reception') then
    raise exception 'Administrator or reception access is required to assign tables.' using errcode = '42501';
  end if;

  select reservation.* into v_reservation
  from public.table_reservations reservation
  where reservation.id = p_reservation_id
  for update;
  if not found or v_reservation.status <> 'confirmed' then
    raise exception 'Only a confirmed reservation can be assigned.' using errcode = '22023';
  end if;
  v_old_table_id := v_reservation.table_id;

  perform table_row.id
  from public.restaurant_tables table_row
  where table_row.id in (v_reservation.table_id, p_table_id)
  order by table_row.id
  for update;

  select table_row.* into v_table
  from public.restaurant_tables table_row
  where table_row.id = p_table_id;
  if not found or v_table.status = 'cleaning' or v_table.capacity < v_reservation.guest_count then
    raise exception 'The selected table cannot accommodate this reservation.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.table_sessions session_row
    where session_row.table_id = p_table_id
      and session_row.closed_at is null
      and session_row.opened_at < v_reservation.ends_at
      and session_row.scheduled_end_at > v_reservation.starts_at
  ) or exists (
    select 1 from public.table_reservations reservation
    where reservation.table_id = p_table_id
      and reservation.id <> p_reservation_id
      and reservation.status in ('confirmed', 'checked_in')
      and reservation.starts_at < v_reservation.ends_at
      and reservation.ends_at > v_reservation.starts_at
  ) then
    raise exception 'The selected table is already assigned during this reservation.'
      using errcode = '23P01';
  end if;

  update public.table_reservations
  set table_id = p_table_id, updated_at = now()
  where id = p_reservation_id
  returning * into v_reservation;

  update public.restaurant_tables table_row
  set status = case
        when table_row.status = 'cleaning' then 'cleaning'
        when exists (
          select 1 from public.table_sessions session_row
          where session_row.table_id = table_row.id and session_row.closed_at is null
        ) then 'occupied'
        when exists (
          select 1 from public.table_reservations reservation
          where reservation.table_id = table_row.id
            and reservation.status = 'confirmed'
            and reservation.ends_at > now()
        ) then 'reserved'
        else 'available'
      end,
      updated_at = now()
  where table_row.id = v_old_table_id and v_old_table_id <> p_table_id;

  update public.restaurant_tables
  set status = case
        when exists (
          select 1 from public.table_sessions session_row
          where session_row.table_id = public.restaurant_tables.id
            and session_row.closed_at is null
        ) then 'occupied'
        else 'reserved'
      end,
      updated_at = now()
  where id = p_table_id and status <> 'cleaning';
  return v_reservation;
end;
$$;

create or replace function public.check_in_table_reservation(p_reservation_id uuid)
returns public.table_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.get_restaurant_staff_role();
  v_reservation public.table_reservations%rowtype;
  v_table public.restaurant_tables%rowtype;
  v_session public.table_sessions%rowtype;
begin
  if coalesce(v_role, '') not in ('admin', 'reception') then
    raise exception 'Administrator or reception access is required to check in a reservation.'
      using errcode = '42501';
  end if;

  select reservation.* into v_reservation
  from public.table_reservations reservation
  where reservation.id = p_reservation_id
  for update;
  if not found or v_reservation.status <> 'confirmed' then
    raise exception 'Only a confirmed reservation can be checked in.' using errcode = '22023';
  end if;
  if v_reservation.starts_at > now() + interval '30 minutes'
    or v_reservation.ends_at <= now()
  then
    raise exception 'This reservation is not within its check-in window.' using errcode = '22023';
  end if;
  select table_row.* into v_table
  from public.restaurant_tables table_row
  where table_row.id = v_reservation.table_id
  for update;
  if not found or v_table.status = 'cleaning' or v_table.capacity < v_reservation.guest_count then
    raise exception 'This table is not ready for check-in.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.table_sessions session_row
    where session_row.table_id = v_table.id and session_row.closed_at is null
  ) then
    raise exception 'This table already has an active dining session.' using errcode = '23P01';
  end if;

  insert into public.table_sessions (
    table_id, reservation_id, customer_id, customer_name, guest_count, scheduled_end_at
  )
  values (
    v_table.id, v_reservation.id, v_reservation.customer_id,
    v_reservation.customer_name, v_reservation.guest_count, v_reservation.ends_at
  )
  returning * into v_session;
  update public.table_reservations
  set status = 'checked_in', checked_in_at = now(), updated_at = now()
  where id = v_reservation.id;
  update public.restaurant_tables
  set status = 'occupied', updated_at = now()
  where id = v_table.id;
  return v_session;
end;
$$;

create or replace function public.release_table_session(p_session_id uuid)
returns public.restaurant_tables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.get_restaurant_staff_role();
  v_session public.table_sessions%rowtype;
  v_table public.restaurant_tables%rowtype;
begin
  if coalesce(v_role, '') not in ('admin', 'reception') then
    raise exception 'Administrator or reception access is required to release a table.'
      using errcode = '42501';
  end if;
  select session_row.* into v_session
  from public.table_sessions session_row
  where session_row.id = p_session_id
  for update;
  if not found or v_session.closed_at is not null then
    raise exception 'The active table session was not found.' using errcode = 'P0002';
  end if;
  select table_row.* into v_table
  from public.restaurant_tables table_row
  where table_row.id = v_session.table_id
  for update;
  if exists (
    select 1 from public.orders order_row
    where order_row.table_session_id = v_session.id
      and order_row.status not in ('Served', 'Cancelled')
  ) then
    raise exception 'Complete or cancel this table’s active orders before releasing it.'
      using errcode = '22023';
  end if;

  update public.table_sessions
  set closed_at = now()
  where id = v_session.id;
  if v_session.reservation_id is not null then
    update public.table_reservations
    set status = 'completed', updated_at = now()
    where id = v_session.reservation_id and status = 'checked_in';
  end if;

  update public.restaurant_tables table_row
  set status = case
        when table_row.status = 'cleaning' then 'cleaning'
        when exists (
          select 1 from public.table_reservations reservation
          where reservation.table_id = table_row.id
            and reservation.status = 'confirmed'
            and reservation.ends_at > now()
        ) then 'reserved'
        else 'available'
      end,
      updated_at = now()
  where table_row.id = v_session.table_id
  returning * into v_table;
  return v_table;
end;
$$;

create or replace function public.set_restaurant_table_status(
  p_table_id uuid,
  p_status text
)
returns public.restaurant_tables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.get_restaurant_staff_role();
  v_table public.restaurant_tables%rowtype;
begin
  if coalesce(v_role, '') not in ('admin', 'reception') then
    raise exception 'Administrator or reception access is required to change table status.'
      using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('available', 'cleaning') then
    raise exception 'Tables can only be marked available or cleaning directly.' using errcode = '22023';
  end if;
  select table_row.* into v_table
  from public.restaurant_tables table_row
  where table_row.id = p_table_id
  for update;
  if not found then
    raise exception 'Restaurant table not found.' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.table_sessions session_row
    where session_row.table_id = p_table_id and session_row.closed_at is null
  ) then
    raise exception 'Release the active dining session before changing this table’s status.'
      using errcode = '22023';
  end if;
  if p_status = 'cleaning' and exists (
    select 1 from public.table_reservations reservation
    where reservation.table_id = p_table_id
      and reservation.status = 'confirmed'
      and reservation.ends_at > now()
  ) then
    raise exception 'A table with an upcoming reservation cannot be marked for cleaning.'
      using errcode = '22023';
  end if;

  update public.restaurant_tables table_row
  set status = case
        when p_status = 'cleaning' then 'cleaning'
        when exists (
          select 1 from public.table_reservations reservation
          where reservation.table_id = table_row.id
            and reservation.status = 'confirmed'
            and reservation.ends_at > now()
        ) then 'reserved'
        else 'available'
      end,
      updated_at = now()
  where table_row.id = p_table_id
  returning * into v_table;
  return v_table;
end;
$$;

create or replace function public.create_restaurant_table(
  p_table_number text,
  p_capacity integer
)
returns public.restaurant_tables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table public.restaurant_tables%rowtype;
  v_table_number text := upper(btrim(coalesce(p_table_number, '')));
begin
  if coalesce(public.get_restaurant_staff_role(), '') <> 'admin' then
    raise exception 'Administrator access is required to add tables.' using errcode = '42501';
  end if;
  if v_table_number !~ '^TABLE-[A-Z0-9-]{1,24}$'
    or p_capacity is null or p_capacity not between 1 and 40
  then
    raise exception 'Enter a table number such as TABLE-09 and a capacity from 1 to 40.'
      using errcode = '22023';
  end if;
  insert into public.restaurant_tables (table_number, capacity)
  values (v_table_number, p_capacity)
  returning * into v_table;
  return v_table;
end;
$$;

create or replace function public.update_restaurant_table(
  p_table_id uuid,
  p_table_number text,
  p_capacity integer
)
returns public.restaurant_tables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table public.restaurant_tables%rowtype;
  v_table_number text := upper(btrim(coalesce(p_table_number, '')));
begin
  if coalesce(public.get_restaurant_staff_role(), '') <> 'admin' then
    raise exception 'Administrator access is required to update tables.' using errcode = '42501';
  end if;
  if p_table_id is null or v_table_number !~ '^TABLE-[A-Z0-9-]{1,24}$'
    or p_capacity is null or p_capacity not between 1 and 40
  then
    raise exception 'Enter a valid table number and a capacity from 1 to 40.'
      using errcode = '22023';
  end if;
  select table_row.* into v_table
  from public.restaurant_tables table_row
  where table_row.id = p_table_id
  for update;
  if not found then
    raise exception 'Restaurant table not found.' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.table_sessions session_row
    where session_row.table_id = p_table_id and session_row.closed_at is null
  ) or exists (
    select 1 from public.table_reservations reservation
    where reservation.table_id = p_table_id
      and reservation.status = 'confirmed'
      and reservation.ends_at > now()
  ) then
    raise exception 'A table with an active session or reservation cannot be edited.'
      using errcode = '22023';
  end if;

  update public.restaurant_tables
  set table_number = v_table_number, capacity = p_capacity, updated_at = now()
  where id = p_table_id
  returning * into v_table;
  return v_table;
end;
$$;

create or replace function public.list_restaurant_table_board()
returns table (
  table_id uuid,
  table_number text,
  capacity integer,
  status text,
  customer_name text,
  guest_count integer,
  session_id uuid,
  reservation_id uuid,
  reservation_starts_at timestamptz,
  reservation_ends_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_restaurant_staff() then
    raise exception 'Restaurant staff access is required to view the table board.' using errcode = '42501';
  end if;
  return query
    select
      table_row.id,
      table_row.table_number,
      table_row.capacity,
      case
        when table_row.status = 'cleaning' then 'cleaning'
        when session_row.id is not null then 'occupied'
        when reservation.id is not null then 'reserved'
        else 'available'
      end,
      coalesce(session_row.customer_name, reservation.customer_name),
      coalesce(session_row.guest_count, reservation.guest_count),
      session_row.id,
      reservation.id,
      reservation.starts_at,
      reservation.ends_at
    from public.restaurant_tables table_row
    left join lateral (
      select session_item.*
      from public.table_sessions session_item
      where session_item.table_id = table_row.id and session_item.closed_at is null
      order by session_item.opened_at desc
      limit 1
    ) session_row on true
    left join lateral (
      select reservation_item.*
      from public.table_reservations reservation_item
      where reservation_item.table_id = table_row.id
        and session_row.id is null
        and reservation_item.status = 'confirmed'
        and reservation_item.ends_at > now()
      order by reservation_item.starts_at
      limit 1
    ) reservation on true
    order by table_row.table_number;
end;
$$;

create or replace function public.list_restaurant_reservations()
returns table (
  reservation_id uuid,
  table_id uuid,
  table_number text,
  customer_name text,
  guest_count integer,
  starts_at timestamptz,
  ends_at timestamptz,
  status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_restaurant_staff() then
    raise exception 'Restaurant staff access is required to view reservations.' using errcode = '42501';
  end if;
  return query
    select reservation.id, reservation.table_id, table_row.table_number,
      reservation.customer_name, reservation.guest_count, reservation.starts_at,
      reservation.ends_at, reservation.status
    from public.table_reservations reservation
    join public.restaurant_tables table_row on table_row.id = reservation.table_id
    where reservation.status = 'checked_in'
      or (reservation.status = 'confirmed' and reservation.ends_at > now())
    order by reservation.starts_at
    limit 500;
end;
$$;

create or replace function public.create_restaurant_order(
  p_table_id text,
  p_customer_name text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := auth.uid();
  v_order_id uuid := gen_random_uuid();
  v_created_at timestamptz := now();
  v_item jsonb;
  v_menu_item public.restaurant_menu_items%rowtype;
  v_options jsonb;
  v_size text;
  v_extras text[];
  v_instructions text;
  v_quantity integer;
  v_unit_price numeric(10, 2);
  v_extra_price numeric(10, 2);
  v_subtotal numeric(10, 2) := 0;
  v_tax numeric(10, 2);
  v_service_charge numeric(10, 2);
  v_total numeric(10, 2);
  v_order public.orders%rowtype;
  v_items jsonb;
begin
  if v_customer_id is null or public.is_restaurant_staff() then
    raise exception 'Customer sign-in is required to place an order.' using errcode = '28000';
  end if;
  if not public.is_active_restaurant_customer(v_customer_id) then
    raise exception 'This customer account is inactive. Contact the restaurant for assistance.'
      using errcode = '42501';
  end if;
  if p_table_id is null or p_table_id !~ '^TABLE-[A-Z0-9-]{1,24}$'
    or not exists (
      select 1 from public.restaurant_tables table_row
      where table_row.table_number = p_table_id
    )
  then
    raise exception 'Choose a registered restaurant table.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_customer_name, ''))) not between 2 and 60
    or coalesce(p_customer_name, '') ~ '[[:cntrl:]]'
  then
    raise exception 'Enter a valid name between 2 and 60 characters.' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'An order must contain a list of items.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) not between 1 and 40 then
    raise exception 'An order must contain between 1 and 40 items.' using errcode = '22023';
  end if;

  insert into public.orders (
    id, customer_id, table_id, customer_name, status, payment_status,
    subtotal, tax, service_charge, discount, total, created_at, updated_at
  )
  values (
    v_order_id, v_customer_id, p_table_id, btrim(p_customer_name), 'Received', 'Unpaid',
    0, 0, 0, 0, 0, v_created_at, v_created_at
  );

  for v_item in select item.value from jsonb_array_elements(p_items) as item(value)
  loop
    v_quantity := (v_item ->> 'quantity')::integer;
    if v_quantity not between 1 and 20 then
      raise exception 'Item quantity must be between 1 and 20.' using errcode = '22023';
    end if;

    select menu_item.* into v_menu_item
    from public.restaurant_menu_items menu_item
    where menu_item.id = v_item ->> 'dishId' and menu_item.available;
    if not found then
      raise exception 'A selected menu item is unavailable.' using errcode = '22023';
    end if;

    v_options := coalesce(v_item -> 'options', '{}'::jsonb);
    v_size := coalesce(v_options ->> 'size', 'Regular');
    if v_size not in ('Regular', 'Large') then
      raise exception 'The selected item size is invalid.' using errcode = '22023';
    end if;
    v_extras := array(
      select jsonb_array_elements_text(coalesce(v_options -> 'extras', '[]'::jsonb))
    );
    if cardinality(v_extras) > 3
      or cardinality(v_extras) <> (
        select count(distinct selected_extra)::integer
        from unnest(v_extras) as selected_options(selected_extra)
      )
      or exists (
        select 1 from unnest(v_extras) selected(name)
        where not exists (
          select 1
          from jsonb_array_elements(v_menu_item.customization_options) customization(value)
          where customization.value ->> 'name' = selected.name
        )
      )
    then
      raise exception 'One or more selected add-ons are not available for this dish.'
        using errcode = '22023';
    end if;

    v_instructions := left(btrim(coalesce(v_options ->> 'instructions', '')), 160);
    select coalesce(sum((customization.value ->> 'price')::numeric), 0)
    into v_extra_price
    from jsonb_array_elements(v_menu_item.customization_options) customization(value)
    where customization.value ->> 'name' = any(v_extras);
    v_unit_price := v_menu_item.base_price
      + case when v_size = 'Large' then 3.00 else 0 end
      + v_extra_price;

    insert into public.order_items (
      order_id, menu_item_id, name, category, image, unit_price, quantity, options
    )
    values (
      v_order_id, v_menu_item.id, v_menu_item.name, v_menu_item.category,
      v_menu_item.image, v_unit_price, v_quantity,
      jsonb_build_object('size', v_size, 'extras', to_jsonb(v_extras), 'instructions', v_instructions)
    );
    v_subtotal := v_subtotal + (v_unit_price * v_quantity);
  end loop;

  v_subtotal := round(v_subtotal, 2);
  v_tax := round(v_subtotal * 0.08, 2);
  v_service_charge := round(v_subtotal * 0.05, 2);
  v_total := v_subtotal + v_tax + v_service_charge;
  update public.orders
  set subtotal = v_subtotal, tax = v_tax, service_charge = v_service_charge,
      discount = 0, total = v_total
  where id = v_order_id
  returning * into v_order;

  insert into public.order_status_history (order_id, status, changed_by, created_at)
  values (v_order_id, 'Received', v_customer_id, v_created_at);

  select coalesce(
    jsonb_agg(jsonb_build_object(
      'id', item.id, 'dishId', item.menu_item_id, 'name', item.name,
      'category', item.category, 'image', item.image, 'unitPrice', item.unit_price,
      'quantity', item.quantity, 'options', item.options
    ) order by item.created_at),
    '[]'::jsonb
  ) into v_items
  from public.order_items item where item.order_id = v_order_id;

  return jsonb_build_object(
    'id', v_order.id, 'tableId', v_order.table_id, 'customerName', v_order.customer_name,
    'items', v_items, 'subtotal', v_order.subtotal, 'tax', v_order.tax,
    'serviceCharge', v_order.service_charge, 'discount', v_order.discount,
    'total', v_order.total, 'status', v_order.status, 'paymentStatus', v_order.payment_status,
    'createdAt', v_order.created_at,
    'statusHistory', jsonb_build_array(
      jsonb_build_object('status', 'Received', 'at', v_created_at, 'staffId', v_customer_id)
    )
  );
end;
$$;

create or replace function public.attach_restaurant_order_to_table_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table public.restaurant_tables%rowtype;
  v_session public.table_sessions%rowtype;
begin
  if auth.role() = 'service_role' then
    return new;
  end if;
  if auth.uid() is null or new.customer_id is distinct from auth.uid() then
    raise exception 'The signed-in customer must place this order.' using errcode = '42501';
  end if;
  if new.customer_name ~ '[[:cntrl:]]' then
    raise exception 'Customer names cannot contain control characters.' using errcode = '22023';
  end if;

  select table_row.* into v_table
  from public.restaurant_tables table_row
  where table_row.table_number = new.table_id
  for update;
  if not found then
    raise exception 'Choose a registered restaurant table.' using errcode = '22023';
  end if;
  if v_table.status = 'cleaning' then
    raise exception 'This table is being cleaned and cannot accept orders.' using errcode = '22023';
  end if;

  select session_row.* into v_session
  from public.table_sessions session_row
  where session_row.table_id = v_table.id and session_row.closed_at is null
  for update;
  if found then
    if v_session.customer_id <> new.customer_id then
      raise exception 'This table is occupied by another dining session.' using errcode = '42501';
    end if;
    new.table_session_id := v_session.id;
    return new;
  end if;
  if exists (
    select 1 from public.table_reservations reservation
    where reservation.table_id = v_table.id
      and reservation.status = 'confirmed'
      and reservation.starts_at < now() + interval '120 minutes'
      and reservation.ends_at > now()
  ) then
    raise exception 'Reception must check in the reservation before this table can accept orders.'
      using errcode = '42501';
  end if;

  insert into public.table_sessions (
    table_id, customer_id, customer_name, guest_count, scheduled_end_at
  )
  values (
    v_table.id, new.customer_id, new.customer_name, 1, now() + interval '120 minutes'
  )
  returning * into v_session;
  update public.restaurant_tables
  set status = 'occupied', updated_at = now()
  where id = v_table.id;
  new.table_session_id := v_session.id;
  return new;
end;
$$;

drop trigger if exists attach_restaurant_order_to_table_session on public.orders;
create trigger attach_restaurant_order_to_table_session
  before insert on public.orders
  for each row execute function public.attach_restaurant_order_to_table_session();

do $$
declare
  v_table text;
begin
  foreach v_table in array array['restaurant_tables', 'table_reservations', 'table_sessions'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;

revoke all on function public.get_available_restaurant_tables(timestamptz, integer, integer) from public, anon;
revoke all on function public.create_table_reservation(uuid, timestamptz, integer, text, uuid, integer) from public, anon;
revoke all on function public.cancel_table_reservation(uuid) from public, anon;
revoke all on function public.assign_table_reservation(uuid, uuid) from public, anon;
revoke all on function public.check_in_table_reservation(uuid) from public, anon;
revoke all on function public.release_table_session(uuid) from public, anon;
revoke all on function public.set_restaurant_table_status(uuid, text) from public, anon;
revoke all on function public.create_restaurant_table(text, integer) from public, anon;
revoke all on function public.update_restaurant_table(uuid, text, integer) from public, anon;
revoke all on function public.list_restaurant_table_board() from public, anon;
revoke all on function public.list_restaurant_reservations() from public, anon;
revoke all on function public.create_restaurant_order(text, text, jsonb) from public, anon;
revoke all on function public.attach_restaurant_order_to_table_session() from public, anon;

grant execute on function public.get_available_restaurant_tables(timestamptz, integer, integer) to authenticated;
grant execute on function public.create_table_reservation(uuid, timestamptz, integer, text, uuid, integer) to authenticated;
grant execute on function public.cancel_table_reservation(uuid) to authenticated;
grant execute on function public.assign_table_reservation(uuid, uuid) to authenticated;
grant execute on function public.check_in_table_reservation(uuid) to authenticated;
grant execute on function public.release_table_session(uuid) to authenticated;
grant execute on function public.set_restaurant_table_status(uuid, text) to authenticated;
grant execute on function public.create_restaurant_table(text, integer) to authenticated;
grant execute on function public.update_restaurant_table(uuid, text, integer) to authenticated;
grant execute on function public.list_restaurant_table_board() to authenticated;
grant execute on function public.list_restaurant_reservations() to authenticated;
grant execute on function public.create_restaurant_order(text, text, jsonb) to authenticated;

notify pgrst, 'reload schema';
