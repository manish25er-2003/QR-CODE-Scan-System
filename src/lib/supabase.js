import { createClient } from '@supabase/supabase-js'
import { defaultCustomizationOptions, initialMenu, initialRestaurantProfile } from '../data/restaurantData.js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)
const missingSupabaseSettings = [
  !supabaseUrl && 'VITE_SUPABASE_URL',
  !supabaseAnonKey && 'VITE_SUPABASE_ANON_KEY',
].filter(Boolean)
export const supabaseConfigurationError = missingSupabaseSettings.length
  ? `Set ${missingSupabaseSettings.join(' and ')} in .env.local for local development or in your hosting provider's build environment, then restart or rebuild the app.`
  : ''
export const supabase = supabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null

function throwIfError(error) {
  if (error) throw new Error(error.message || 'The restaurant service could not complete that request.')
}

export function mapRemoteOrder(row) {
  return {
    id: row.id,
    tableId: row.table_id ?? row.tableId,
    customerName: row.customer_name ?? row.customerName,
    customerId: row.customer_id ?? row.customerId,
    items: row.order_items?.map((item) => ({
      id: item.id,
      dishId: item.menu_item_id,
      name: item.name,
      category: item.category,
      image: item.image,
      unitPrice: Number(item.unit_price),
      quantity: item.quantity,
      options: item.options || {},
    })) ?? row.items ?? [],
    subtotal: Number(row.subtotal),
    tax: Number(row.tax),
    serviceCharge: Number(row.service_charge ?? row.serviceCharge),
    discount: Number(row.discount || 0),
    total: Number(row.total),
    status: row.status,
    paymentStatus: row.payment_status ?? row.paymentStatus,
    createdAt: row.created_at ?? row.createdAt,
    statusHistory: row.order_status_history
      ?.map((item) => ({
        status: item.status,
        at: item.created_at,
        staffId: item.changed_by,
      }))
      .sort((a, b) => new Date(a.at) - new Date(b.at)) ?? row.statusHistory ?? [],
  }
}

export function mapRemoteTable(row) {
  return {
    databaseId: row.id,
    id: row.table_number,
    capacity: Number(row.capacity),
    status: row.status,
  }
}

export async function fetchRestaurantTables() {
  const { data, error } = await supabase
    .from('restaurant_tables')
    .select('id, table_number, capacity, status')
    .order('table_number')
  throwIfError(error)
  return (data || []).map(mapRemoteTable)
}

export async function fetchRestaurantTableBoard() {
  const { data, error } = await supabase.rpc('list_restaurant_table_board')
  throwIfError(error)
  return data || []
}

export async function fetchRestaurantReservations() {
  const { data, error } = await supabase.rpc('list_restaurant_reservations')
  throwIfError(error)
  return data || []
}

export async function fetchCustomerReservations() {
  const { data, error } = await supabase
    .from('table_reservations')
    .select('id, table_id, customer_id, customer_name, guest_count, starts_at, ends_at, status, created_at')
    .order('starts_at', { ascending: false })
  throwIfError(error)
  return data || []
}

export async function fetchAvailableRestaurantTables(startsAt, guestCount, durationMinutes = 90) {
  const { data, error } = await supabase.rpc('get_available_restaurant_tables', {
    p_starts_at: startsAt,
    p_guest_count: guestCount,
    p_duration_minutes: durationMinutes,
  })
  throwIfError(error)
  return data || []
}

export async function fetchCustomerTableAvailability(startsAt, guestCount, durationMinutes = 90) {
  const { data, error } = await supabase.rpc('get_customer_table_availability', {
    p_starts_at: startsAt,
    p_guest_count: guestCount,
    p_duration_minutes: durationMinutes,
  })
  throwIfError(error)
  return data || []
}

export async function createRemoteReservation({
  tableId,
  startsAt,
  guestCount,
  customerName,
  requestId = globalThis.crypto.randomUUID(),
  durationMinutes = 90,
}) {
  const { data, error } = await supabase.rpc('create_table_reservation', {
    p_table_id: tableId,
    p_starts_at: startsAt,
    p_guest_count: guestCount,
    p_customer_name: customerName,
    p_request_id: requestId,
    p_duration_minutes: durationMinutes,
  })
  throwIfError(error)
  return data
}

export async function cancelRemoteReservation(reservationId) {
  const { data, error } = await supabase.rpc('cancel_table_reservation', {
    p_reservation_id: reservationId,
  })
  throwIfError(error)
  return data
}

export async function assignRemoteReservation(reservationId, tableId) {
  const { data, error } = await supabase.rpc('assign_table_reservation', {
    p_reservation_id: reservationId,
    p_table_id: tableId,
  })
  throwIfError(error)
  return data
}

export async function checkInRemoteReservation(reservationId) {
  const { data, error } = await supabase.rpc('check_in_table_reservation', {
    p_reservation_id: reservationId,
  })
  throwIfError(error)
  return data
}

export async function releaseRemoteTableSession(sessionId) {
  const { data, error } = await supabase.rpc('release_table_session', {
    p_session_id: sessionId,
  })
  throwIfError(error)
  return data
}

export async function startRemoteTableSession({ tableNumber, customerName, guestCount = 1 }) {
  const { data, error } = await supabase.rpc('start_customer_table_session', {
    p_table_number: tableNumber,
    p_customer_name: customerName,
    p_guest_count: guestCount,
  })
  throwIfError(error)
  return data
}

export async function setRemoteTableStatus(tableId, status) {
  const { data, error } = await supabase.rpc('set_restaurant_table_status', {
    p_table_id: tableId,
    p_status: status,
  })
  throwIfError(error)
  return data
}

export async function createRemoteTable(tableNumber, capacity) {
  const { data, error } = await supabase.rpc('create_restaurant_table', {
    p_table_number: tableNumber,
    p_capacity: capacity,
  })
  throwIfError(error)
  return data
}

export async function updateRemoteTable(tableId, tableNumber, capacity) {
  const { data, error } = await supabase.rpc('update_restaurant_table', {
    p_table_id: tableId,
    p_table_number: tableNumber,
    p_capacity: capacity,
  })
  throwIfError(error)
  return data
}

export function mapRemoteMenuItem(row) {
  const fallback = initialMenu.find((item) => item.id === row.id)
  return {
    ...fallback,
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description ?? fallback?.description ?? '',
    ingredients: row.ingredients ?? fallback?.ingredients ?? '',
    price: Number(row.base_price),
    image: row.image,
    available: row.available,
    vegetarian: row.vegetarian ?? fallback?.vegetarian ?? true,
    bestseller: row.bestseller ?? fallback?.bestseller ?? false,
    rating: Number(row.rating ?? fallback?.rating ?? 0),
    prepTimeMinutes: row.prep_time_minutes == null
      ? fallback?.prepTimeMinutes ?? null
      : Number(row.prep_time_minutes),
    customizations: Array.isArray(row.customization_options)
      ? row.customization_options
      : fallback?.customizations || defaultCustomizationOptions,
  }
}

export async function fetchRestaurantMenu() {
  const { data, error } = await supabase
    .from('restaurant_menu_items')
    .select('*')
    .order('name', { ascending: true })
  throwIfError(error)
  return (data || []).map(mapRemoteMenuItem)
}

export async function saveRemoteMenuItem(dish) {
  const { data, error } = await supabase
    .from('restaurant_menu_items')
    .upsert({
      id: dish.id,
      name: dish.name.trim(),
      category: dish.category,
      description: dish.description.trim(),
      ingredients: dish.ingredients.trim(),
      base_price: Number(dish.price),
      image: dish.image,
      available: Boolean(dish.available),
      vegetarian: Boolean(dish.vegetarian),
      bestseller: Boolean(dish.bestseller),
      rating: Number(dish.rating),
      prep_time_minutes: dish.prepTimeMinutes == null || dish.prepTimeMinutes === ''
        ? null
        : Number(dish.prepTimeMinutes),
      customization_options: dish.customizations,
    }, { onConflict: 'id' })
    .select('*')
    .single()
  throwIfError(error)
  return mapRemoteMenuItem(data)
}

export async function deleteRemoteMenuItem(dishId) {
  const { error } = await supabase
    .from('restaurant_menu_items')
    .delete()
    .eq('id', dishId)
  throwIfError(error)
}

export async function fetchRestaurantProfile() {
  const { data, error } = await supabase
    .from('restaurant_profile')
    .select('name, address, email, phone, opening_hours')
    .eq('id', 1)
    .maybeSingle()
  throwIfError(error)
  if (!data) return initialRestaurantProfile
  return {
    name: data.name,
    address: data.address,
    email: data.email,
    phone: data.phone,
    openingHours: data.opening_hours,
  }
}

export async function saveRemoteRestaurantProfile(profile) {
  const { data, error } = await supabase
    .from('restaurant_profile')
    .upsert({
      id: 1,
      name: profile.name.trim(),
      address: profile.address.trim(),
      email: profile.email.trim(),
      phone: profile.phone.trim(),
      opening_hours: profile.openingHours.trim(),
    }, { onConflict: 'id' })
    .select('name, address, email, phone, opening_hours')
    .single()
  throwIfError(error)
  return {
    name: data.name,
    address: data.address,
    email: data.email,
    phone: data.phone,
    openingHours: data.opening_hours,
  }
}

export async function fetchOrders() {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*), order_status_history(*)')
    .order('created_at', { ascending: false })
  throwIfError(error)
  return (data || []).map(mapRemoteOrder)
}

export async function fetchCustomerProfiles() {
  const { data, error } = await supabase
    .from('customer_profiles')
    .select('customer_id, full_name, email, phone, is_guest, is_active, registered_at, updated_at')
    .order('registered_at', { ascending: false })
  throwIfError(error)
  return data || []
}

export async function fetchCustomerProfile(customerId) {
  const { data, error } = await supabase
    .from('customer_profiles')
    .select('customer_id, full_name, email, phone, is_guest, is_active, registered_at, updated_at')
    .eq('customer_id', customerId)
    .maybeSingle()
  throwIfError(error)
  return data
}

export async function fetchCustomerActiveTableSession(customerId) {
  const { data, error } = await supabase
    .from('table_sessions')
    .select('table_id, customer_name, opened_at')
    .eq('customer_id', customerId)
    .is('closed_at', null)
    .order('opened_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  throwIfError(error)
  return data
}

export async function fetchCustomerActivity(customerId) {
  const { data, error } = await supabase
    .from('customer_activity')
    .select('id, customer_id, event_type, related_order_id, related_product_id, details, created_at')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .limit(1000)
  throwIfError(error)
  return data || []
}

export async function fetchCustomerActivitySummaries() {
  const { data, error } = await supabase.rpc('list_customer_activity_summaries')
  throwIfError(error)
  return data || []
}

export async function fetchCustomerAuditLog(customerId) {
  const { data, error } = await supabase
    .from('customer_admin_audit_log')
    .select('id, admin_id, customer_id, action, previous_values, updated_values, created_at')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .limit(100)
  throwIfError(error)
  return data || []
}

export async function saveRemoteCustomerProfile({ fullName, email, phone }) {
  const { data, error } = await supabase.rpc('save_customer_profile', {
    p_full_name: fullName,
    p_email: email,
    p_phone: phone || null,
  })
  throwIfError(error)
  return data
}

export async function saveRemoteCustomerName(fullName) {
  const { data, error } = await supabase.rpc('save_customer_name', {
    p_full_name: fullName,
  })
  throwIfError(error)
  return data
}

export async function setRemoteCustomerStatus(customerId, isActive) {
  const { data, error } = await supabase.rpc('set_customer_account_status', {
    p_customer_id: customerId,
    p_is_active: isActive,
  })
  throwIfError(error)
  return data
}

export async function updateRemoteCustomerContact({ customerId, fullName, phone }) {
  const { data, error } = await supabase.rpc('update_customer_contact', {
    p_customer_id: customerId,
    p_full_name: fullName,
    p_phone: phone || null,
  })
  throwIfError(error)
  return data
}

export async function recordRemoteCustomerActivity({
  eventType,
  orderId = null,
  productId = null,
  quantity = null,
}) {
  const { error } = await supabase.rpc('record_customer_activity', {
    p_event_type: eventType,
    p_related_order_id: orderId,
    p_related_product_id: productId,
    p_quantity: quantity,
  })
  throwIfError(error)
}

export async function createRemoteOrder({ tableId, customerName, items }) {
  const { data, error } = await supabase.rpc('create_restaurant_order', {
    p_table_id: tableId,
    p_customer_name: customerName,
    p_items: items.map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      options: {
        size: item.options?.size || 'Regular',
        extras: item.options?.extras || [],
        instructions: item.options?.instructions || '',
      },
    })),
  })
  throwIfError(error)
  return mapRemoteOrder(data)
}

export async function updateRemoteOrderStatus(orderId, status) {
  const { error } = await supabase.rpc('update_restaurant_order_status', {
    p_order_id: orderId,
    p_status: status,
  })
  throwIfError(error)
}

export async function recordRemotePayment(orderId) {
  const { error } = await supabase.rpc('record_restaurant_payment', {
    p_order_id: orderId,
  })
  throwIfError(error)
}

export async function fetchOrderMessages(orderId) {
  const { data, error } = await supabase
    .from('order_messages')
    .select('id, order_id, sender_id, sender_kind, body, created_at, read_at')
    .eq('order_id', orderId)
    .order('created_at', { ascending: true })
  throwIfError(error)
  return data || []
}

export async function insertOrderMessage({ orderId, senderId, body }) {
  const { data, error } = await supabase
    .from('order_messages')
    .insert({ order_id: orderId, sender_id: senderId, body })
    .select('id, order_id, sender_id, sender_kind, body, created_at, read_at')
    .single()
  throwIfError(error)
  return data
}

export async function markRemoteMessagesRead(orderId) {
  const { error } = await supabase.rpc('mark_order_messages_read', {
    p_order_id: orderId,
  })
  throwIfError(error)
}

export async function fetchMessageSummaries() {
  const { data, error } = await supabase
    .from('order_messages')
    .select('order_id, sender_id, read_at')
  throwIfError(error)
  return data || []
}
