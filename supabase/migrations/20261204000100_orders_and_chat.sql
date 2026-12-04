create extension if not exists pgcrypto with schema extensions;

create table if not exists public.restaurant_menu_items (
  id text primary key,
  name text not null,
  category text not null,
  base_price numeric(10, 2) not null check (base_price >= 0),
  image text not null,
  available boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.restaurant_menu_items (id, name, category, base_price, image, available)
values
  ('dish-margherita', 'Margherita Classica', 'Pizza', 14.50, 'https://images.unsplash.com/photo-1579751626657-72bc17010498?auto=format&fit=crop&w=900&q=85', true),
  ('dish-truffle-pizza', 'Wild Mushroom Truffle', 'Pizza', 18.00, 'https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?auto=format&fit=crop&w=900&q=85', true),
  ('dish-pepperoni', 'Pepperoni Piccante', 'Pizza', 17.00, 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=900&q=85', true),
  ('dish-garden-pizza', 'Garden Harvest', 'Pizza', 16.00, 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=85', true),
  ('dish-house-burger', 'The House Burger', 'Burgers', 16.50, 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85', true),
  ('dish-chicken-burger', 'Crispy Chicken Club', 'Burgers', 15.00, 'https://images.unsplash.com/photo-1606755962773-d324e0a13086?auto=format&fit=crop&w=900&q=85', true),
  ('dish-portobello', 'Portobello Stack', 'Burgers', 14.00, 'https://images.unsplash.com/photo-1520072959219-c595dc870360?auto=format&fit=crop&w=900&q=85', true),
  ('dish-double-smash', 'Double Smash', 'Burgers', 18.00, 'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=900&q=85', true),
  ('dish-pappardelle', 'Pappardelle Bolognese', 'Pasta', 19.00, 'https://images.unsplash.com/photo-1551183053-bf91a1d81141?auto=format&fit=crop&w=900&q=85', true),
  ('dish-lemon-pasta', 'Lemon Ricotta Rigatoni', 'Pasta', 17.00, 'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?auto=format&fit=crop&w=900&q=85', true),
  ('dish-pesto-pasta', 'Basil Pesto Linguine', 'Pasta', 16.50, 'https://images.unsplash.com/photo-1556761223-4c4282c73f77?auto=format&fit=crop&w=900&q=85', true),
  ('dish-seafood-pasta', 'Seafood Tagliatelle', 'Pasta', 22.00, 'https://images.unsplash.com/photo-1563379926898-05f4575a45d8?auto=format&fit=crop&w=900&q=85', true),
  ('dish-burrata', 'Burrata & Heirloom Tomato', 'Starters', 13.00, 'https://images.unsplash.com/photo-1608039829572-78524f79c4c7?auto=format&fit=crop&w=900&q=85', true),
  ('dish-garlic-bread', 'Rosemary Garlic Bread', 'Starters', 8.00, 'https://images.unsplash.com/photo-1549931319-a545dcf3bc73?auto=format&fit=crop&w=900&q=85', true),
  ('dish-crab-cakes', 'Golden Crab Cakes', 'Starters', 15.00, 'https://images.unsplash.com/photo-1559847844-5315695dadae?auto=format&fit=crop&w=900&q=85', true),
  ('dish-bruschetta', 'Tomato Bruschetta', 'Starters', 10.00, 'https://images.unsplash.com/photo-1572695157366-5e585ab2b69f?auto=format&fit=crop&w=900&q=85', true),
  ('dish-truffle-fries', 'Truffle Parmesan Fries', 'Snacks', 9.00, 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=85', true),
  ('dish-arancini', 'Wild Mushroom Arancini', 'Snacks', 11.00, 'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=900&q=85', true),
  ('dish-cold-brew', 'Vanilla Cold Brew', 'Beverages', 6.00, 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=85', true),
  ('dish-lemonade', 'Blood Orange Lemonade', 'Beverages', 5.50, 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=900&q=85', true),
  ('dish-milkshake', 'Salted Caramel Shake', 'Beverages', 7.50, 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?auto=format&fit=crop&w=900&q=85', true),
  ('dish-tiramisu', 'Classic Tiramisu', 'Desserts', 9.00, 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=900&q=85', true),
  ('dish-cheesecake', 'New York Cheesecake', 'Desserts', 9.50, 'https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&w=900&q=85', true),
  ('dish-chocolate-cake', 'Flourless Chocolate Cake', 'Desserts', 10.00, 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=900&q=85', true)
on conflict (id) do update set
  name = excluded.name,
  category = excluded.category,
  base_price = excluded.base_price,
  image = excluded.image;

create table if not exists public.restaurant_staff (
  user_id uuid primary key references auth.users (id) on delete restrict,
  role text not null check (role in ('admin', 'kitchen', 'reception')),
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users (id) on delete restrict,
  table_id text not null check (table_id ~ '^TABLE-(0[1-8]|[1-8])$'),
  customer_name text not null check (length(btrim(customer_name)) between 2 and 60),
  status text not null default 'Received'
    check (status in ('Received', 'Confirmed', 'Preparing', 'Ready', 'Served', 'Cancelled')),
  payment_status text not null default 'Unpaid'
    check (payment_status in ('Unpaid', 'Paid')),
  subtotal numeric(10, 2) not null check (subtotal >= 0),
  tax numeric(10, 2) not null check (tax >= 0),
  service_charge numeric(10, 2) not null check (service_charge >= 0),
  discount numeric(10, 2) not null default 0 check (discount >= 0),
  total numeric(10, 2) not null check (total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  menu_item_id text not null references public.restaurant_menu_items (id) on delete restrict,
  name text not null,
  category text not null,
  image text not null,
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  quantity integer not null check (quantity between 1 and 20),
  options jsonb not null default '{}'::jsonb
    check (jsonb_typeof(options) = 'object'),
  created_at timestamptz not null default now()
);

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  status text not null check (status in ('Received', 'Confirmed', 'Preparing', 'Ready', 'Served', 'Cancelled')),
  changed_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.order_messages (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  sender_id uuid not null references auth.users (id) on delete restrict,
  sender_kind text not null default 'customer' check (sender_kind in ('customer', 'staff')),
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists orders_customer_created_idx
  on public.orders (customer_id, created_at desc);
create index if not exists orders_status_created_idx
  on public.orders (status, created_at);
create index if not exists order_items_order_idx on public.order_items (order_id);
create index if not exists order_status_history_order_created_idx
  on public.order_status_history (order_id, created_at);
create index if not exists order_messages_order_created_idx
  on public.order_messages (order_id, created_at);
create index if not exists order_messages_unread_idx
  on public.order_messages (order_id, read_at) where read_at is null;

create or replace function public.is_restaurant_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.restaurant_staff staff
    where staff.user_id = (select auth.uid())
  );
$$;

create or replace function public.get_restaurant_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select staff.role
  from public.restaurant_staff staff
  where staff.user_id = (select auth.uid())
  limit 1;
$$;

alter table public.restaurant_menu_items enable row level security;
alter table public.restaurant_staff enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.order_messages enable row level security;

drop policy if exists "Authenticated users can read available menu items" on public.restaurant_menu_items;
create policy "Authenticated users can read available menu items"
  on public.restaurant_menu_items for select to authenticated
  using (available or public.is_restaurant_staff());

drop policy if exists "Staff can read staff roles" on public.restaurant_staff;
create policy "Staff can read staff roles"
  on public.restaurant_staff for select to authenticated
  using (user_id = (select auth.uid()) or public.get_restaurant_staff_role() = 'admin');

drop policy if exists "Customers and staff can read permitted orders" on public.orders;
create policy "Customers and staff can read permitted orders"
  on public.orders for select to authenticated
  using (customer_id = (select auth.uid()) or public.is_restaurant_staff());

drop policy if exists "Customers and staff can read permitted order items" on public.order_items;
create policy "Customers and staff can read permitted order items"
  on public.order_items for select to authenticated
  using (
    exists (
      select 1 from public.orders order_row
      where order_row.id = order_id
        and (order_row.customer_id = (select auth.uid()) or public.is_restaurant_staff())
    )
  );

drop policy if exists "Customers and staff can read permitted status history" on public.order_status_history;
create policy "Customers and staff can read permitted status history"
  on public.order_status_history for select to authenticated
  using (
    exists (
      select 1 from public.orders order_row
      where order_row.id = order_id
        and (order_row.customer_id = (select auth.uid()) or public.is_restaurant_staff())
    )
  );

drop policy if exists "Order participants can read messages" on public.order_messages;
create policy "Order participants can read messages"
  on public.order_messages for select to authenticated
  using (
    exists (
      select 1 from public.orders order_row
      where order_row.id = order_id
        and (order_row.customer_id = (select auth.uid()) or public.is_restaurant_staff())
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
        and (order_row.customer_id = (select auth.uid()) or public.is_restaurant_staff())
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
    where menu_item.id = v_item ->> 'dishId'
      and menu_item.available;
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
        select 1 from unnest(v_extras) extra
        where extra not in ('Extra cheese', 'Roasted garlic', 'Chilli honey')
      )
    then
      raise exception 'One or more selected extras are invalid.' using errcode = '22023';
    end if;
    v_instructions := left(btrim(coalesce(v_options ->> 'instructions', '')), 160);
    v_unit_price := v_menu_item.base_price
      + case when v_size = 'Large' then 3.00 else 0 end
      + coalesce((
        select sum(extra.price)
        from (values
          ('Extra cheese', 2.00::numeric),
          ('Roasted garlic', 1.25::numeric),
          ('Chilli honey', 1.50::numeric)
        ) as extra(name, price)
        where extra.name = any(v_extras)
      ), 0);

    insert into public.order_items (
      order_id, menu_item_id, name, category, image, unit_price, quantity, options
    )
    values (
      v_order_id, v_menu_item.id, v_menu_item.name, v_menu_item.category,
      v_menu_item.image, v_unit_price, v_quantity,
      jsonb_build_object(
        'size', v_size,
        'extras', to_jsonb(v_extras),
        'instructions', v_instructions
      )
    );
    v_subtotal := v_subtotal + (v_unit_price * v_quantity);
  end loop;

  v_subtotal := round(v_subtotal, 2);
  v_tax := round(v_subtotal * 0.08, 2);
  v_service_charge := round(v_subtotal * 0.05, 2);
  v_total := v_subtotal + v_tax + v_service_charge;

  update public.orders
  set subtotal = v_subtotal,
      tax = v_tax,
      service_charge = v_service_charge,
      total = v_total
  where id = v_order_id
  returning * into v_order;

  insert into public.order_status_history (order_id, status, changed_by, created_at)
  values (v_order_id, 'Received', v_customer_id, v_created_at);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', item.id,
        'dishId', item.menu_item_id,
        'name', item.name,
        'category', item.category,
        'image', item.image,
        'unitPrice', item.unit_price,
        'quantity', item.quantity,
        'options', item.options
      ) order by item.created_at
    ),
    '[]'::jsonb
  ) into v_items
  from public.order_items item
  where item.order_id = v_order_id;

  return jsonb_build_object(
    'id', v_order.id,
    'tableId', v_order.table_id,
    'customerName', v_order.customer_name,
    'items', v_items,
    'subtotal', v_order.subtotal,
    'tax', v_order.tax,
    'serviceCharge', v_order.service_charge,
    'discount', v_order.discount,
    'total', v_order.total,
    'status', v_order.status,
    'paymentStatus', v_order.payment_status,
    'createdAt', v_order.created_at,
    'statusHistory', jsonb_build_array(
      jsonb_build_object('status', 'Received', 'at', v_created_at, 'staffId', v_customer_id)
    )
  );
end;
$$;

create or replace function public.update_restaurant_order_status(
  p_order_id uuid,
  p_status text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_staff_role text := public.get_restaurant_staff_role();
begin
  if v_staff_role is null then
    raise exception 'Staff access is required to update order status.' using errcode = '42501';
  end if;
  if p_status not in ('Received', 'Confirmed', 'Preparing', 'Ready', 'Served', 'Cancelled') then
    raise exception 'The requested order status is invalid.' using errcode = '22023';
  end if;
  if p_status <> 'Cancelled' and v_staff_role not in ('admin', 'kitchen') then
    raise exception 'Only kitchen staff or an admin can advance an order.' using errcode = '42501';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;
  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;

  if not (
    (v_order.status = 'Received' and p_status in ('Confirmed', 'Cancelled'))
    or (v_order.status = 'Confirmed' and p_status in ('Preparing', 'Cancelled'))
    or (v_order.status = 'Preparing' and p_status in ('Ready', 'Cancelled'))
    or (v_order.status = 'Ready' and p_status in ('Served', 'Cancelled'))
  ) then
    raise exception 'This order cannot move from % to %.', v_order.status, p_status
      using errcode = '22023';
  end if;

  update public.orders
  set status = p_status, updated_at = now()
  where id = p_order_id;
  insert into public.order_status_history (order_id, status, changed_by)
  values (p_order_id, p_status, auth.uid());
  return p_order_id;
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
  where id = p_order_id;
  if not found then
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
      and (order_row.customer_id = auth.uid() or public.is_restaurant_staff())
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

create or replace function public.set_order_message_sender_kind()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.sender_kind := case
    when exists (
      select 1 from public.restaurant_staff staff where staff.user_id = new.sender_id
    ) then 'staff'
    else 'customer'
  end;
  return new;
end;
$$;

drop trigger if exists set_order_message_sender_kind on public.order_messages;
create trigger set_order_message_sender_kind
  before insert on public.order_messages
  for each row execute function public.set_order_message_sender_kind();

revoke all on function public.is_restaurant_staff() from public, anon;
revoke all on function public.get_restaurant_staff_role() from public, anon;
revoke all on function public.set_order_message_sender_kind() from public, anon;
revoke all on function public.create_restaurant_order(text, text, jsonb) from public, anon;
revoke all on function public.update_restaurant_order_status(uuid, text) from public, anon;
revoke all on function public.record_restaurant_payment(uuid) from public, anon;
revoke all on function public.mark_order_messages_read(uuid) from public, anon;
grant execute on function public.is_restaurant_staff() to authenticated;
grant execute on function public.get_restaurant_staff_role() to authenticated;
grant execute on function public.create_restaurant_order(text, text, jsonb) to authenticated;
grant execute on function public.update_restaurant_order_status(uuid, text) to authenticated;
grant execute on function public.record_restaurant_payment(uuid) to authenticated;
grant execute on function public.mark_order_messages_read(uuid) to authenticated;

grant usage on schema public to authenticated;
grant select on public.restaurant_menu_items to authenticated;
grant select on public.restaurant_staff to authenticated;
grant select on public.orders, public.order_items, public.order_status_history to authenticated;
grant select, insert on public.order_messages to authenticated;

do $$
declare
  v_table text;
begin
  foreach v_table in array array['orders', 'order_messages'] loop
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
