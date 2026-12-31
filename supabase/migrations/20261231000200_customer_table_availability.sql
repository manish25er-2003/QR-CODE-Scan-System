alter table public.customer_profiles
  alter column email drop not null;
alter table public.customer_profiles
  add column if not exists is_guest boolean not null default false;

create or replace function public.save_customer_profile(
  p_full_name text,
  p_email text,
  p_phone text default null
)
returns public.customer_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := auth.uid();
  v_profile public.customer_profiles%rowtype;
begin
  if v_customer_id is null or public.is_restaurant_staff() then
    raise exception 'Customer sign-in is required to save a customer profile.' using errcode = '42501';
  end if;
  if exists (
    select 1 from auth.users user_row
    where user_row.id = v_customer_id and user_row.is_anonymous
  ) then
    raise exception 'Create an email/password customer account before saving a registered profile.' using errcode = '42501';
  end if;
  if not public.is_active_restaurant_customer(v_customer_id) then
    raise exception 'This customer account is inactive. Contact the restaurant for assistance.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_full_name, ''))) not between 2 and 120
    or length(btrim(coalesce(p_email, ''))) not between 3 and 254
    or (p_phone is not null and length(btrim(p_phone)) not between 3 and 40)
    or coalesce(p_full_name, '') ~ '[[:cntrl:]]'
  then
    raise exception 'Enter a valid name, email address, and optional phone number.' using errcode = '22023';
  end if;

  insert into public.customer_profiles (customer_id, full_name, email, phone, is_guest)
  values (
    v_customer_id, btrim(p_full_name), lower(btrim(p_email)),
    nullif(btrim(coalesce(p_phone, '')), ''), false
  )
  on conflict (customer_id) do update
  set full_name = excluded.full_name,
      email = excluded.email,
      phone = excluded.phone,
      is_guest = false,
      registered_at = case
        when public.customer_profiles.is_guest then now()
        else public.customer_profiles.registered_at
      end,
      updated_at = now()
  returning * into v_profile;
  return v_profile;
end;
$$;

create or replace function public.save_customer_name(p_full_name text)
returns public.customer_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := auth.uid();
  v_email text;
  v_is_guest boolean;
  v_profile public.customer_profiles%rowtype;
begin
  if v_customer_id is null or public.is_restaurant_staff() then
    raise exception 'Customer sign-in is required to save a customer name.' using errcode = '42501';
  end if;
  if not public.is_active_restaurant_customer(v_customer_id) then
    raise exception 'This customer account is inactive. Contact the restaurant for assistance.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_full_name, ''))) not between 2 and 120
    or coalesce(p_full_name, '') ~ '[[:cntrl:]]'
  then
    raise exception 'Enter a valid name with 2–120 characters.' using errcode = '22023';
  end if;

  select user_row.email, user_row.is_anonymous
  into v_email, v_is_guest
  from auth.users user_row
  where user_row.id = v_customer_id;
  if not found then
    raise exception 'The signed-in customer account could not be found.' using errcode = '28000';
  end if;

  insert into public.customer_profiles (customer_id, full_name, email, is_guest)
  values (
    v_customer_id,
    btrim(p_full_name),
    case when v_is_guest then null else nullif(lower(btrim(coalesce(v_email, ''))), '') end,
    v_is_guest
  )
  on conflict (customer_id) do update
  set full_name = excluded.full_name,
      email = case
        when excluded.is_guest then null
        else coalesce(public.customer_profiles.email, excluded.email)
      end,
      is_guest = excluded.is_guest,
      updated_at = now()
  returning * into v_profile;
  return v_profile;
end;
$$;

create or replace function public.log_customer_registration_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_guest then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if not old.is_guest then
      return new;
    end if;
  end if;
  insert into public.customer_activity (customer_id, event_type, details, created_at)
  values (
    new.customer_id,
    'customer_registered',
    jsonb_build_object('registration_method', 'email_password'),
    new.registered_at
  );
  return new;
end;
$$;

drop trigger if exists customer_profile_registration_activity on public.customer_profiles;
create trigger customer_profile_registration_activity
  after insert or update on public.customer_profiles
  for each row execute function public.log_customer_registration_activity();

create or replace function public.get_customer_table_availability(
  p_starts_at timestamptz,
  p_guest_count integer,
  p_duration_minutes integer default 90
)
returns table (
  table_id uuid,
  table_number text,
  capacity integer,
  status text,
  is_available boolean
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
  if public.get_restaurant_staff_role() is not null
    or not public.is_active_restaurant_customer(auth.uid())
  then
    raise exception 'An active customer session is required to check table availability.'
      using errcode = '42501';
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
    select
      table_row.id,
      table_row.table_number,
      table_row.capacity,
      case
        when table_row.status = 'cleaning' then 'cleaning'
        when table_row.status = 'occupied' or exists (
          select 1 from public.table_sessions session_row
          where session_row.table_id = table_row.id and session_row.closed_at is null
        ) then 'occupied'
        when exists (
          select 1 from public.table_reservations reservation
          where reservation.table_id = table_row.id
            and reservation.status in ('confirmed', 'checked_in')
            and reservation.starts_at < p_starts_at + make_interval(mins => p_duration_minutes)
            and reservation.ends_at > p_starts_at
        ) then 'reserved'
        else 'available'
      end,
      table_row.capacity >= p_guest_count
        and table_row.status not in ('cleaning', 'occupied')
        and not exists (
          select 1 from public.table_sessions session_row
          where session_row.table_id = table_row.id and session_row.closed_at is null
        )
        and not exists (
          select 1 from public.table_reservations reservation
          where reservation.table_id = table_row.id
            and reservation.status in ('confirmed', 'checked_in')
            and reservation.starts_at < p_starts_at + make_interval(mins => p_duration_minutes)
            and reservation.ends_at > p_starts_at
        )
    from public.restaurant_tables table_row
    order by table_row.table_number;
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
  if v_table.status in ('cleaning', 'occupied') or v_table.capacity < p_guest_count then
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
  ) then
    raise exception 'That table has just been reserved. Choose another available table.'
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
  set status = 'reserved', updated_at = now()
  where id = p_table_id and status <> 'cleaning';
  return v_reservation;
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

  update public.restaurant_tables
  set status = 'cleaning', updated_at = now()
  where id = v_session.table_id
  returning * into v_table;
  return v_table;
end;
$$;

create or replace function public.start_customer_table_session(
  p_table_number text,
  p_customer_name text,
  p_guest_count integer default 1
)
returns public.table_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := auth.uid();
  v_role text := public.get_restaurant_staff_role();
  v_table public.restaurant_tables%rowtype;
  v_reservation public.table_reservations%rowtype;
  v_session public.table_sessions%rowtype;
begin
  if v_customer_id is null or v_role is not null then
    raise exception 'Customer sign-in is required to start a table session.' using errcode = '42501';
  end if;
  if not public.is_active_restaurant_customer(v_customer_id) then
    raise exception 'This customer account is inactive.' using errcode = '42501';
  end if;
  if p_table_number is null
    or p_table_number !~ '^TABLE-[A-Z0-9-]{1,24}$'
    or p_guest_count not between 1 and 40
    or length(btrim(coalesce(p_customer_name, ''))) not between 2 and 120
    or coalesce(p_customer_name, '') ~ '[[:cntrl:]]'
  then
    raise exception 'Enter a valid table number, name, and party size.' using errcode = '22023';
  end if;

  perform public.save_customer_name(p_customer_name);

  select table_row.* into v_table
  from public.restaurant_tables table_row
  where table_row.table_number = upper(btrim(p_table_number))
  for update;
  if not found then
    raise exception 'The selected table does not exist.' using errcode = 'P0002';
  end if;
  if v_table.status = 'cleaning'
    or v_table.status = 'occupied'
    or exists (
      select 1 from public.table_sessions session_row
      where session_row.table_id = v_table.id and session_row.closed_at is null
    )
  then
    raise exception 'Sorry, this table is not available. Please select another table.'
      using errcode = '23P01';
  end if;

  select reservation.* into v_reservation
  from public.table_reservations reservation
  where reservation.table_id = v_table.id
    and reservation.customer_id = v_customer_id
    and reservation.status = 'confirmed'
    and reservation.starts_at <= now() + interval '30 minutes'
    and reservation.ends_at > now()
  order by reservation.starts_at
  limit 1
  for update;

  if v_reservation.id is not null then
    insert into public.table_sessions (
      table_id, reservation_id, customer_id, customer_name, guest_count, scheduled_end_at
    )
    values (
      v_table.id, v_reservation.id, v_customer_id, btrim(p_customer_name),
      p_guest_count, v_reservation.ends_at
    )
    returning * into v_session;
    update public.table_reservations
    set status = 'checked_in', checked_in_at = now(), updated_at = now()
    where id = v_reservation.id;
  elsif v_table.status = 'reserved' or exists (
    select 1 from public.table_reservations reservation
    where reservation.table_id = v_table.id
      and reservation.status in ('confirmed', 'checked_in')
      and reservation.starts_at <= now() + interval '30 minutes'
      and reservation.ends_at > now()
  ) then
    raise exception 'Sorry, this table is not available. Please select another table.'
      using errcode = '23P01';
  else
    insert into public.table_sessions (
      table_id, customer_id, customer_name, guest_count, scheduled_end_at
    )
    values (
      v_table.id, v_customer_id, btrim(p_customer_name),
      p_guest_count, now() + interval '4 hours'
    )
    returning * into v_session;
  end if;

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
    raise exception 'Administrator or reception access is required to complete a customer visit.'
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
    raise exception 'Complete or cancel this table’s active orders before checkout.'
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

  update public.restaurant_tables
  set status = 'cleaning', updated_at = now()
  where id = v_session.table_id
  returning * into v_table;
  return v_table;
end;
$$;

revoke all on function public.get_customer_table_availability(timestamptz, integer, integer) from public, anon;
grant execute on function public.get_customer_table_availability(timestamptz, integer, integer) to authenticated;
revoke all on function public.save_customer_name(text) from public, anon;
grant execute on function public.save_customer_name(text) to authenticated;
revoke all on function public.start_customer_table_session(text, text, integer) from public, anon;
grant execute on function public.start_customer_table_session(text, text, integer) to authenticated;

notify pgrst, 'reload schema';
