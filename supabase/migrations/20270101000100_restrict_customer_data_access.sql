drop policy if exists "Customers and staff can read customer profiles" on public.customer_profiles;
create policy "Customers and authorized staff can read customer profiles"
  on public.customer_profiles for select to authenticated
  using (
    customer_id = (select auth.uid())
    or coalesce(public.get_restaurant_staff_role(), '') in ('admin', 'reception')
  );

drop policy if exists "Restaurant staff can read customer activity" on public.customer_activity;
create policy "Authorized staff can read customer activity"
  on public.customer_activity for select to authenticated
  using (coalesce(public.get_restaurant_staff_role(), '') in ('admin', 'reception'));

drop policy if exists "Restaurant staff can read customer audit log" on public.customer_admin_audit_log;
create policy "Authorized staff can read customer audit log"
  on public.customer_admin_audit_log for select to authenticated
  using (coalesce(public.get_restaurant_staff_role(), '') in ('admin', 'reception'));

create or replace function public.list_customer_activity_summaries()
returns table (customer_id uuid, last_active_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(public.get_restaurant_staff_role(), '') not in ('admin', 'reception') then
    raise exception 'Administrator or reception access is required to view customer activity.' using errcode = '42501';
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

revoke all on function public.list_customer_activity_summaries() from public, anon;
grant execute on function public.list_customer_activity_summaries() to authenticated;
