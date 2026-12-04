alter table public.restaurant_menu_items
  add column if not exists description text,
  add column if not exists ingredients text,
  add column if not exists vegetarian boolean,
  add column if not exists bestseller boolean,
  add column if not exists rating numeric(2, 1),
  add column if not exists prep_time_minutes integer,
  add column if not exists customization_options jsonb not null default
    '[{"name":"Extra cheese","price":2.00},{"name":"Roasted garlic","price":1.25},{"name":"Chilli honey","price":1.50}]'::jsonb;

alter table public.order_items
  alter column menu_item_id drop not null;

alter table public.order_items
  drop constraint if exists order_items_menu_item_id_fkey;

alter table public.order_items
  add constraint order_items_menu_item_id_fkey
  foreign key (menu_item_id) references public.restaurant_menu_items (id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurant_menu_items_prep_time_check'
      and conrelid = 'public.restaurant_menu_items'::regclass
  ) then
    alter table public.restaurant_menu_items
      add constraint restaurant_menu_items_prep_time_check
      check (prep_time_minutes is null or prep_time_minutes between 1 and 240);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurant_menu_items_customizations_check'
      and conrelid = 'public.restaurant_menu_items'::regclass
  ) then
    alter table public.restaurant_menu_items
      add constraint restaurant_menu_items_customizations_check
      check (
        case
          when jsonb_typeof(customization_options) = 'array'
            then jsonb_array_length(customization_options) <= 12
          else false
        end
      );
  end if;
end;
$$;

create table if not exists public.restaurant_profile (
  id smallint primary key default 1 check (id = 1),
  name text not null check (length(btrim(name)) between 1 and 120),
  address text not null check (length(btrim(address)) between 1 and 240),
  email text not null check (length(btrim(email)) between 3 and 254),
  phone text not null check (length(btrim(phone)) between 3 and 40),
  opening_hours text not null check (length(btrim(opening_hours)) between 1 and 120),
  updated_at timestamptz not null default now()
);

insert into public.restaurant_profile (id, name, address, email, phone, opening_hours)
values (1, 'Table & Thyme', '28 Garden Lane, Portland, OR 97205',
  'hello@tableandthyme.example', '(503) 555-0184', '11:00 AM – 10:00 PM')
on conflict (id) do nothing;

alter table public.restaurant_menu_items enable row level security;
alter table public.restaurant_profile enable row level security;

drop policy if exists "Restaurant administrators can add menu items" on public.restaurant_menu_items;
create policy "Restaurant administrators can add menu items"
  on public.restaurant_menu_items for insert to authenticated
  with check (public.get_restaurant_staff_role() = 'admin');

drop policy if exists "Restaurant administrators can update menu items" on public.restaurant_menu_items;
create policy "Restaurant administrators can update menu items"
  on public.restaurant_menu_items for update to authenticated
  using (public.get_restaurant_staff_role() = 'admin')
  with check (public.get_restaurant_staff_role() = 'admin');

drop policy if exists "Restaurant administrators can remove menu items" on public.restaurant_menu_items;
create policy "Restaurant administrators can remove menu items"
  on public.restaurant_menu_items for delete to authenticated
  using (public.get_restaurant_staff_role() = 'admin');

drop policy if exists "Authenticated users can read restaurant profile" on public.restaurant_profile;
create policy "Authenticated users can read restaurant profile"
  on public.restaurant_profile for select to authenticated
  using (true);

drop policy if exists "Restaurant administrators can add restaurant profile" on public.restaurant_profile;
create policy "Restaurant administrators can add restaurant profile"
  on public.restaurant_profile for insert to authenticated
  with check (public.get_restaurant_staff_role() = 'admin');

drop policy if exists "Restaurant administrators can update restaurant profile" on public.restaurant_profile;
create policy "Restaurant administrators can update restaurant profile"
  on public.restaurant_profile for update to authenticated
  using (public.get_restaurant_staff_role() = 'admin')
  with check (public.get_restaurant_staff_role() = 'admin');

grant select, insert, update, delete on public.restaurant_menu_items to authenticated;
grant select, insert, update on public.restaurant_profile to authenticated;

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
        select 1
        from unnest(v_extras) selected(name)
        where not exists (
          select 1
          from jsonb_array_elements(v_menu_item.customization_options) customization(value)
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

do $$
declare
  v_table text;
begin
  foreach v_table in array array['restaurant_menu_items', 'restaurant_profile'] loop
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
