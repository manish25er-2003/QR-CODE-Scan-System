create table if not exists public.customer_profiles (
  customer_id uuid primary key references auth.users (id) on delete restrict,
  full_name text not null check (length(btrim(full_name)) between 2 and 120),
  email text not null check (length(btrim(email)) between 3 and 254),
  phone text check (phone is null or length(btrim(phone)) between 3 and 40),
  is_active boolean not null default true,
  registered_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.customer_activity (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users (id) on delete restrict,
  event_type text not null check (event_type in (
    'customer_registered',
    'customer_signed_in',
    'menu_opened',
    'product_viewed',
    'cart_item_added',
    'cart_item_removed',
    'cart_quantity_updated',
    'checkout_started',
    'order_placed',
    'order_status_changed',
    'payment_recorded',
    'order_tracking_opened',
    'customer_message_sent'
  )),
  related_order_id uuid references public.orders (id) on delete set null,
  related_product_id text references public.restaurant_menu_items (id) on delete set null,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create table if not exists public.customer_admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references auth.users (id) on delete restrict,
  customer_id uuid not null references auth.users (id) on delete restrict,
  action text not null check (action in ('account_status_changed', 'customer_profile_updated')),
  previous_values jsonb not null default '{}'::jsonb,
  updated_values jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists customer_profiles_email_idx
  on public.customer_profiles (lower(email));
create index if not exists customer_activity_customer_created_idx
  on public.customer_activity (customer_id, created_at desc);
create index if not exists customer_activity_type_created_idx
  on public.customer_activity (event_type, created_at desc);
create index if not exists customer_admin_audit_customer_created_idx
  on public.customer_admin_audit_log (customer_id, created_at desc);

create or replace function public.list_customer_activity_summaries()
returns table (customer_id uuid, last_active_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_restaurant_staff() then
    raise exception 'Restaurant staff access is required to view customer activity.' using errcode = '42501';
  end if;
  return query
    select activity.customer_id, max(activity.created_at)
    from public.customer_activity activity
    where activity.event_type in (
      'customer_registered', 'menu_opened', 'product_viewed', 'cart_item_added',
      'cart_item_removed', 'cart_quantity_updated', 'checkout_started',
      'customer_signed_in', 'order_placed', 'order_tracking_opened', 'customer_message_sent'
    )
    group by activity.customer_id;
end;
$$;

alter table public.customer_profiles enable row level security;
alter table public.customer_activity enable row level security;
alter table public.customer_admin_audit_log enable row level security;

drop policy if exists "Customers and staff can read customer profiles" on public.customer_profiles;
create policy "Customers and staff can read customer profiles"
  on public.customer_profiles for select to authenticated
  using (customer_id = (select auth.uid()) or public.is_restaurant_staff());

drop policy if exists "Restaurant staff can read customer activity" on public.customer_activity;
create policy "Restaurant staff can read customer activity"
  on public.customer_activity for select to authenticated
  using (public.is_restaurant_staff());

drop policy if exists "Restaurant staff can read customer audit log" on public.customer_admin_audit_log;
create policy "Restaurant staff can read customer audit log"
  on public.customer_admin_audit_log for select to authenticated
  using (public.is_restaurant_staff());

grant select on public.customer_profiles to authenticated;
grant select on public.customer_activity to authenticated;
grant select on public.customer_admin_audit_log to authenticated;

create or replace function public.is_active_restaurant_customer(p_customer_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_customer_id is distinct from (select auth.uid())
      and not public.is_restaurant_staff()
      then false
    else coalesce(
      (select profile.is_active
       from public.customer_profiles profile
       where profile.customer_id = p_customer_id),
      true
    )
  end;
$$;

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
  then
    raise exception 'Enter a valid name, email address, and optional phone number.' using errcode = '22023';
  end if;

  insert into public.customer_profiles (customer_id, full_name, email, phone)
  values (v_customer_id, btrim(p_full_name), lower(btrim(p_email)), nullif(btrim(coalesce(p_phone, '')), ''))
  on conflict (customer_id) do update
  set full_name = excluded.full_name,
      email = excluded.email,
      phone = excluded.phone,
      updated_at = now()
  returning * into v_profile;
  return v_profile;
end;
$$;

create or replace function public.set_customer_account_status(
  p_customer_id uuid,
  p_is_active boolean
)
returns public.customer_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.customer_profiles%rowtype;
  v_previous boolean;
begin
  if coalesce(public.get_restaurant_staff_role(), '') not in ('admin', 'reception') then
    raise exception 'Administrator or reception access is required to change customer accounts.' using errcode = '42501';
  end if;
  if p_customer_id is null or p_is_active is null then
    raise exception 'Choose a customer and account status.' using errcode = '22023';
  end if;

  select profile.is_active into v_previous
  from public.customer_profiles profile
  where profile.customer_id = p_customer_id
  for update;
  if not found then
    raise exception 'Registered customer not found.' using errcode = 'P0002';
  end if;

  update public.customer_profiles
  set is_active = p_is_active, updated_at = now()
  where customer_id = p_customer_id
  returning * into v_profile;

  insert into public.customer_admin_audit_log (
    admin_id, customer_id, action, previous_values, updated_values
  )
  values (
    auth.uid(),
    p_customer_id,
    'account_status_changed',
    jsonb_build_object('is_active', v_previous),
    jsonb_build_object('is_active', p_is_active)
  );
  return v_profile;
end;
$$;

create or replace function public.update_customer_contact(
  p_customer_id uuid,
  p_full_name text,
  p_phone text default null
)
returns public.customer_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.customer_profiles%rowtype;
  v_after public.customer_profiles%rowtype;
begin
  if coalesce(public.get_restaurant_staff_role(), '') not in ('admin', 'reception') then
    raise exception 'Administrator or reception access is required to edit customer details.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_full_name, ''))) not between 2 and 120
    or (p_phone is not null and length(btrim(p_phone)) not between 3 and 40)
  then
    raise exception 'Enter a valid customer name and optional phone number.' using errcode = '22023';
  end if;

  select profile.* into v_before
  from public.customer_profiles profile
  where profile.customer_id = p_customer_id
  for update;
  if not found then
    raise exception 'Registered customer not found.' using errcode = 'P0002';
  end if;

  update public.customer_profiles
  set full_name = btrim(p_full_name),
      phone = nullif(btrim(coalesce(p_phone, '')), ''),
      updated_at = now()
  where customer_id = p_customer_id
  returning * into v_after;

  insert into public.customer_admin_audit_log (
    admin_id, customer_id, action, previous_values, updated_values
  )
  values (
    auth.uid(),
    p_customer_id,
    'customer_profile_updated',
    jsonb_build_object('full_name', v_before.full_name, 'phone', v_before.phone),
    jsonb_build_object('full_name', v_after.full_name, 'phone', v_after.phone)
  );
  return v_after;
end;
$$;

create or replace function public.record_customer_activity(
  p_event_type text,
  p_related_order_id uuid default null,
  p_related_product_id text default null,
  p_quantity integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := auth.uid();
  v_activity_id uuid;
  v_product_name text;
  v_details jsonb := '{}'::jsonb;
begin
  if v_customer_id is null or public.is_restaurant_staff() then
    raise exception 'Customer sign-in is required to record customer activity.' using errcode = '42501';
  end if;
  if not public.is_active_restaurant_customer(v_customer_id) then
    raise exception 'This customer account is inactive.' using errcode = '42501';
  end if;
  if p_event_type is null or p_event_type not in (
    'menu_opened', 'product_viewed', 'cart_item_added', 'cart_item_removed',
    'cart_quantity_updated', 'checkout_started', 'order_tracking_opened', 'customer_signed_in'
  ) then
    raise exception 'This customer activity type is not allowed.' using errcode = '22023';
  end if;
  if p_related_order_id is not null and not exists (
    select 1 from public.orders order_row
    where order_row.id = p_related_order_id
      and order_row.customer_id = v_customer_id
  ) then
    raise exception 'The related order does not belong to this customer.' using errcode = '42501';
  end if;
  if p_related_product_id is not null then
    select menu_item.name into v_product_name
    from public.restaurant_menu_items menu_item
    where menu_item.id = p_related_product_id;
    if not found then
      raise exception 'The related menu item was not found.' using errcode = '22023';
    end if;
    v_details := jsonb_build_object('product_name', v_product_name);
  end if;
  if p_event_type in ('cart_item_added', 'cart_item_removed', 'cart_quantity_updated') then
    if p_quantity is null or p_quantity < 1 then
      raise exception 'Choose a valid item quantity.' using errcode = '22023';
    end if;
    v_details := v_details || jsonb_build_object('quantity', p_quantity);
  end if;

  insert into public.customer_activity (
    customer_id, event_type, related_order_id, related_product_id, details
  )
  values (
    v_customer_id, p_event_type, p_related_order_id, p_related_product_id, v_details
  )
  returning id into v_activity_id;
  return v_activity_id;
end;
$$;

create or replace function public.log_customer_order_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.customer_activity (customer_id, event_type, related_order_id, details)
    values (new.customer_id, 'order_placed', new.id, jsonb_build_object('status', new.status));
    return new;
  end if;

  if old.status is distinct from new.status then
    insert into public.customer_activity (customer_id, event_type, related_order_id, details)
    values (new.customer_id, 'order_status_changed', new.id, jsonb_build_object('status', new.status));
  end if;
  if old.payment_status is distinct from new.payment_status and new.payment_status = 'Paid' then
    insert into public.customer_activity (customer_id, event_type, related_order_id, details)
    values (new.customer_id, 'payment_recorded', new.id, jsonb_build_object('payment_status', new.payment_status));
  end if;
  return new;
end;
$$;

create or replace function public.log_customer_message_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid;
begin
  select order_row.customer_id into v_customer_id
  from public.orders order_row
  where order_row.id = new.order_id;
  if new.sender_id = v_customer_id then
    insert into public.customer_activity (customer_id, event_type, related_order_id)
    values (v_customer_id, 'customer_message_sent', new.order_id);
  end if;
  return new;
end;
$$;

create or replace function public.log_customer_registration_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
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
  after insert on public.customer_profiles
  for each row execute function public.log_customer_registration_activity();

drop trigger if exists customer_order_activity on public.orders;
create trigger customer_order_activity
  after insert or update of status, payment_status on public.orders
  for each row execute function public.log_customer_order_activity();

drop trigger if exists customer_message_activity on public.order_messages;
create trigger customer_message_activity
  after insert on public.order_messages
  for each row execute function public.log_customer_message_activity();

drop policy if exists "Customers and staff can read permitted orders" on public.orders;
create policy "Customers and staff can read permitted orders"
  on public.orders for select to authenticated
  using (
    (customer_id = (select auth.uid()) and public.is_active_restaurant_customer(customer_id))
    or public.is_restaurant_staff()
  );

drop policy if exists "Customers and staff can read permitted order items" on public.order_items;
create policy "Customers and staff can read permitted order items"
  on public.order_items for select to authenticated
  using (
    exists (
      select 1 from public.orders order_row
      where order_row.id = order_id
        and (
          (order_row.customer_id = (select auth.uid()) and public.is_active_restaurant_customer(order_row.customer_id))
          or public.is_restaurant_staff()
        )
    )
  );

drop policy if exists "Customers and staff can read permitted status history" on public.order_status_history;
create policy "Customers and staff can read permitted status history"
  on public.order_status_history for select to authenticated
  using (
    exists (
      select 1 from public.orders order_row
      where order_row.id = order_id
        and (
          (order_row.customer_id = (select auth.uid()) and public.is_active_restaurant_customer(order_row.customer_id))
          or public.is_restaurant_staff()
        )
    )
  );

drop policy if exists "Order participants can read messages" on public.order_messages;
create policy "Order participants can read messages"
  on public.order_messages for select to authenticated
  using (
    exists (
      select 1 from public.orders order_row
      where order_row.id = order_id
        and (
          (order_row.customer_id = (select auth.uid()) and public.is_active_restaurant_customer(order_row.customer_id))
          or public.is_restaurant_staff()
        )
    )
  );

drop policy if exists "Order participants can send messages as themselves" on public.order_messages;
create policy "Order participants can send messages as themselves"
  on public.order_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.orders order_row
      where order_row.id = order_id
        and (
          (order_row.customer_id = (select auth.uid()) and public.is_active_restaurant_customer(order_row.customer_id))
          or public.is_restaurant_staff()
        )
    )
  );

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
  if v_customer_id is null then
    raise exception 'Sign in is required to place an order.' using errcode = '28000';
  end if;
  if not public.is_active_restaurant_customer(v_customer_id) then
    raise exception 'This customer account is inactive. Contact the restaurant for assistance.' using errcode = '42501';
  end if;
  if p_table_id !~ '^TABLE-(0[1-8]|[1-8])$' then
    raise exception 'Choose a valid restaurant table.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_customer_name, ''))) not between 2 and 60 then
    raise exception 'Enter a name between 2 and 60 characters.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) <> 'array' then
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
      or cardinality(v_extras) <> cardinality(array(select distinct extra from unnest(v_extras) extra))
      or exists (
        select 1 from unnest(v_extras) selected(name)
        where not exists (
          select 1 from jsonb_array_elements(v_menu_item.customization_options) customization(value)
          where customization.value ->> 'name' = selected.name
        )
      )
    then
      raise exception 'One or more selected add-ons are not available for this dish.' using errcode = '22023';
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

create or replace function public.record_restaurant_payment(p_order_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff_role text := public.get_restaurant_staff_role();
begin
  if coalesce(v_staff_role, '') not in ('admin', 'reception') then
    raise exception 'Reception or admin access is required to record payment.' using errcode = '42501';
  end if;

  update public.orders
  set payment_status = 'Paid', updated_at = now()
  where id = p_order_id and payment_status <> 'Paid';
  if not found then
    if exists (select 1 from public.orders where id = p_order_id and payment_status = 'Paid') then
      return p_order_id;
    end if;
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  return p_order_id;
end;
$$;

create or replace function public.mark_order_messages_read(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.orders order_row
    where order_row.id = p_order_id
      and (
        (order_row.customer_id = auth.uid() and public.is_active_restaurant_customer(order_row.customer_id))
        or public.is_restaurant_staff()
      )
  ) then
    raise exception 'You cannot access messages for this order.' using errcode = '42501';
  end if;

  update public.order_messages
  set read_at = now()
  where order_id = p_order_id
    and sender_id <> auth.uid()
    and read_at is null;
end;
$$;

do $$
declare
  v_table text;
begin
  foreach v_table in array array['customer_profiles', 'customer_activity', 'customer_admin_audit_log'] loop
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

revoke all on function public.is_active_restaurant_customer(uuid) from public, anon;
revoke all on function public.save_customer_profile(text, text, text) from public, anon;
revoke all on function public.set_customer_account_status(uuid, boolean) from public, anon;
revoke all on function public.update_customer_contact(uuid, text, text) from public, anon;
revoke all on function public.record_customer_activity(text, uuid, text, integer) from public, anon;
revoke all on function public.create_restaurant_order(text, text, jsonb) from public, anon;
revoke all on function public.record_restaurant_payment(uuid) from public, anon;
revoke all on function public.list_customer_activity_summaries() from public, anon;
revoke all on function public.mark_order_messages_read(uuid) from public, anon;

grant execute on function public.is_active_restaurant_customer(uuid) to authenticated;
grant execute on function public.save_customer_profile(text, text, text) to authenticated;
grant execute on function public.set_customer_account_status(uuid, boolean) to authenticated;
grant execute on function public.update_customer_contact(uuid, text, text) to authenticated;
grant execute on function public.record_customer_activity(text, uuid, text, integer) to authenticated;
grant execute on function public.create_restaurant_order(text, text, jsonb) to authenticated;
grant execute on function public.record_restaurant_payment(uuid) to authenticated;
grant execute on function public.list_customer_activity_summaries() to authenticated;
grant execute on function public.mark_order_messages_read(uuid) to authenticated;
