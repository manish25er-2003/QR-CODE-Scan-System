import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  initialMenu,
  initialOrders,
  initialRestaurantProfile,
  initialTables,
} from '../data/restaurantData.js'
import { calculateOrderTotals } from '../utils/pricing.js'
import {
  createRemoteOrder,
  deleteRemoteMenuItem,
  fetchRestaurantMenu,
  fetchRestaurantProfile,
  fetchCustomerProfile,
  fetchCustomerActiveTableSession,
  fetchMessageSummaries,
  fetchOrders,
  fetchRestaurantTables,
  insertOrderMessage,
  markRemoteMessagesRead,
  recordRemotePayment,
  recordRemoteCustomerActivity,
  saveRemoteMenuItem,
  saveRemoteRestaurantProfile,
  saveRemoteCustomerProfile,
  saveRemoteCustomerName,
  setRemoteCustomerStatus,
  updateRemoteCustomerContact,
  supabase,
  supabaseConfigurationError,
  supabaseConfigured,
  updateRemoteOrderStatus,
  startRemoteTableSession,
} from '../lib/supabase.js'
import { findActiveTable } from '../utils/tableIdentification.js'

const STORAGE_KEY = 'table-and-thyme-demo-v1'
const RestaurantContext = createContext(null)

const freshState = () => ({
  menu: initialMenu,
  tables: initialTables,
  orders: initialOrders,
  cart: [],
  customer: { name: '', tableId: '', tableVerified: false },
  restaurantProfile: initialRestaurantProfile,
})

function readState() {
  const fallback = freshState()

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (!saved) return fallback
    const parsed = JSON.parse(saved)
    if (parsed && typeof parsed === 'object') delete parsed.isAdminAuthenticated

    return {
      ...fallback,
      ...parsed,
      menu: Array.isArray(parsed.menu) ? parsed.menu : fallback.menu,
      tables: Array.isArray(parsed.tables) ? parsed.tables : fallback.tables,
      orders: Array.isArray(parsed.orders) ? parsed.orders : fallback.orders,
      cart: Array.isArray(parsed.cart) ? parsed.cart : fallback.cart,
      customer: parsed.customer && typeof parsed.customer === 'object'
        ? {
            ...fallback.customer,
            ...parsed.customer,
            name: typeof parsed.customer.name === 'string' ? parsed.customer.name : '',
            tableId: typeof parsed.customer.tableId === 'string' ? parsed.customer.tableId : '',
            tableVerified: parsed.customer.tableVerified === true,
          }
        : fallback.customer,
      restaurantProfile:
        parsed.restaurantProfile && typeof parsed.restaurantProfile === 'object'
          ? { ...fallback.restaurantProfile, ...parsed.restaurantProfile }
          : fallback.restaurantProfile,
    }
  } catch (error) {
    console.error('Could not read the restaurant demo data from localStorage.', error)
    return fallback
  }
}

function makeId(prefix) {
  const suffix =
    globalThis.crypto?.randomUUID?.().slice(0, 8).toUpperCase() ??
    Math.random().toString(36).slice(2, 10).toUpperCase()
  return `${prefix}-${suffix}`
}

export function RestaurantProvider({ children }) {
  const [state, setState] = useState(readState)
  const [storageError, setStorageError] = useState('')
  const [remoteOrders, setRemoteOrders] = useState([])
  const [remoteTables, setRemoteTables] = useState(initialTables)
  const [remoteMenu, setRemoteMenu] = useState(initialMenu)
  const [remoteRestaurantProfile, setRemoteRestaurantProfile] = useState(initialRestaurantProfile)
  const [authUser, setAuthUser] = useState(null)
  const [staffRole, setStaffRole] = useState(null)
  const [remoteCustomerProfile, setRemoteCustomerProfile] = useState(null)
  const authUserRef = useRef(authUser)
  authUserRef.current = authUser
  const [backend, setBackend] = useState({
    configured: supabaseConfigured,
    loading: supabaseConfigured,
    ready: !supabaseConfigured,
    online: navigator.onLine,
    error: supabaseConfigurationError,
    tableManagementReady: false,
    tableManagementError: '',
  })

  const refreshRemoteOrders = useCallback(async () => {
    const orders = await fetchOrders()
    setRemoteOrders(orders)
    return orders
  }, [])
  const refreshRemoteTables = useCallback(async () => {
    try {
      const tables = await fetchRestaurantTables()
      setRemoteTables(tables)
      setBackend((current) => ({
        ...current,
        tableManagementReady: true,
        tableManagementError: '',
      }))
      return tables
    } catch (error) {
      setBackend((current) => ({
        ...current,
        tableManagementReady: false,
        tableManagementError: error.message || 'Could not load restaurant tables.',
      }))
      throw error
    }
  }, [])

  useEffect(() => {
    const updateConnection = () => {
      setBackend((current) => ({ ...current, online: navigator.onLine }))
    }
    window.addEventListener('online', updateConnection)
    window.addEventListener('offline', updateConnection)
    return () => {
      window.removeEventListener('online', updateConnection)
      window.removeEventListener('offline', updateConnection)
    }
  }, [])

  useEffect(() => {
    if (!supabaseConfigured) return undefined

    let active = true
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return
      const previousUser = authUserRef.current
      const currentUser = session?.user || null
      authUserRef.current = currentUser
      setAuthUser(currentUser)
      if (event === 'SIGNED_OUT') {
        setStaffRole(null)
        setRemoteOrders([])
        setRemoteTables(initialTables)
        if (previousUser?.is_anonymous) setRemoteCustomerProfile(null)
        setBackend((current) => ({
          ...current,
          loading: true,
          ready: false,
          tableManagementReady: false,
          tableManagementError: '',
        }))
      } else if (event === 'SIGNED_IN') {
        setRemoteOrders([])
        setRemoteCustomerProfile(null)
        setBackend((current) => ({ ...current, loading: true, ready: false }))
      }
    })

    async function initializeSession() {
      try {
        const { data, error } = await supabase.auth.getSession()
        if (error) throw error
        let user = data.session?.user
        if (!user) {
          const result = await supabase.auth.signInAnonymously()
          if (result.error) throw result.error
          user = result.data.user
        }
        if (active) {
          setAuthUser(user)
          setBackend((current) => ({ ...current, loading: true, error: '' }))
        }
      } catch (error) {
        console.error('Could not establish a secure restaurant session.', error)
        if (active) {
          setBackend((current) => ({
            ...current,
            loading: false,
            ready: false,
            error: error.message || 'Could not connect to the restaurant service.',
          }))
        }
      }
    }

    void initializeSession()
    return () => {
      active = false
      authListener.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!supabaseConfigured || !authUser?.id) return undefined

    let active = true
    const channel = supabase
      .channel(`orders-${authUser.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        void refreshRemoteOrders().catch((error) => {
          console.error('Could not refresh restaurant orders after a live update.', error)
          if (active) setBackend((current) => ({ ...current, error: error.message }))
        })

      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurant_menu_items' }, () => {
        void fetchRestaurantMenu().then((menu) => {
          if (active) setRemoteMenu(menu)
        }).catch((error) => {
          console.error('Could not refresh the shared restaurant menu.', error)
          if (active) setBackend((current) => ({ ...current, error: error.message }))
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurant_profile' }, () => {
        void fetchRestaurantProfile().then((profile) => {
          if (active) setRemoteRestaurantProfile(profile)
        }).catch((error) => {
          console.error('Could not refresh the shared restaurant profile.', error)
          if (active) setBackend((current) => ({ ...current, error: error.message }))
        })
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'customer_profiles',
        filter: `customer_id=eq.${authUser.id}`,
      }, () => {
        void fetchCustomerProfile(authUser.id).then((profile) => {
          if (!active) return
          setRemoteCustomerProfile(profile)
          setState((current) => ({
            ...current,
            customer: { ...current.customer, name: profile?.full_name || '' },
          }))
          if (profile?.is_active === false) setRemoteOrders([])
        }).catch((error) => {
          console.error('Could not refresh the customer account status.', error)
          if (active) setBackend((current) => ({ ...current, error: error.message }))
        })
      })
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'table_sessions',
        filter: `customer_id=eq.${authUser.id}`,
      }, (payload) => {
        if (!payload.new?.closed_at) return
        setState((current) => ({
          ...current,
          customer: { ...current.customer, name: '', tableId: '', tableVerified: false },
          cart: [],
        }))
        setRemoteCustomerProfile(null)
        window.dispatchEvent(new CustomEvent('restaurant-table-session-ended'))
        if (authUser.is_anonymous) {
          void supabase.auth.signOut().then(async ({ error }) => {
            if (error) console.error('Could not automatically sign out the temporary customer session.', error)
            const { error: anonymousError } = await supabase.auth.signInAnonymously()
            if (anonymousError) console.error('Could not create a fresh temporary customer session.', anonymousError)
          })
        }
      })
      .subscribe((status, error) => {
        if (!active) return
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setBackend((current) => ({
            ...current,
            error: error?.message || 'Live order updates are disconnected. Reconnect to refresh.',
          }))
        } else if (status === 'SUBSCRIBED') {
          setBackend((current) => ({ ...current, error: '' }))
        }
      })

    async function loadOrdersAndRole() {
      setBackend((current) => ({ ...current, loading: true, ready: false, error: '' }))
      try {
        const [{ data: role, error: roleError }, orders, menu, restaurantProfile, customerProfile] = await Promise.all([
          supabase.rpc('get_restaurant_staff_role'),
          fetchOrders(),
          fetchRestaurantMenu(),
          fetchRestaurantProfile(),
          fetchCustomerProfile(authUser.id),
        ])
        if (roleError) throw roleError
        if (!active) return
        setStaffRole(role || null)
        setRemoteOrders(orders)
        setRemoteMenu(menu)
        setRemoteRestaurantProfile(restaurantProfile)
        setRemoteCustomerProfile(customerProfile)
        let loadedTables = null
        try {
          loadedTables = await refreshRemoteTables()
        } catch (tableError) {
          console.error('Table reservations are unavailable until their database migration is applied.', tableError)
        }
        let activeTableSession = null
        if (!role && loadedTables) {
          try {
            activeTableSession = await fetchCustomerActiveTableSession(authUser.id)
          } catch (sessionError) {
            console.error('Could not restore the customer’s active table session.', sessionError)
          }
        }
        if (!active) return
        if (!role) {
          const activeTable = loadedTables?.find((table) => table.databaseId === activeTableSession?.table_id)
          setState((current) => ({
            ...current,
            customer: {
              ...current.customer,
              name: customerProfile?.full_name || '',
              tableId: activeTable?.id || '',
              tableVerified: Boolean(activeTable),
            },
          }))
        }
        setBackend((current) => ({ ...current, loading: false, ready: true, error: '' }))
      } catch (error) {
        console.error('Could not load shared restaurant orders.', error)
        if (active) {
          setBackend((current) => ({
            ...current,
            loading: false,
            ready: false,
            error: error.message || 'Could not load shared restaurant orders.',
          }))
        }
      }
    }

    void loadOrdersAndRole()
    return () => {
      active = false
      void supabase.removeChannel(channel)
    }
  }, [authUser?.id, refreshRemoteOrders, refreshRemoteTables])

  useEffect(() => {
    if (!supabaseConfigured || !authUser?.id || !backend.tableManagementReady) return undefined
    let active = true
    const channel = supabase
      .channel(`restaurant-tables-${authUser.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurant_tables' }, () => {
        void refreshRemoteTables().catch((error) => {
          console.error('Could not refresh restaurant tables after a live update.', error)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'table_reservations' }, () => {
        void refreshRemoteTables().catch((error) => {
          console.error('Could not refresh restaurant tables after a reservation update.', error)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'table_sessions' }, () => {
        void refreshRemoteTables().catch((error) => {
          console.error('Could not refresh restaurant tables after a session update.', error)
        })
      })
      .subscribe((status, error) => {
        if (!active) return
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setBackend((current) => ({
            ...current,
            tableManagementError: error?.message || 'Live table updates are disconnected. Reload to refresh.',
          }))
        } else if (status === 'SUBSCRIBED') {
          setBackend((current) => ({ ...current, tableManagementError: '' }))
        }
      })
    return () => {
      active = false
      void supabase.removeChannel(channel)
    }
  }, [authUser?.id, backend.tableManagementReady, refreshRemoteTables])

  useEffect(() => {
    try {
      const persistedState = { ...state }
      delete persistedState.isAdminAuthenticated
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persistedState))
      setStorageError('')
    } catch (error) {
      console.error('Could not save the restaurant demo data to localStorage.', error)
      setStorageError('Changes could not be saved in this browser. Free up storage space and try again.')
    }
  }, [state])

  useEffect(() => {
    const syncFromOtherTab = (event) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return

      try {
        const saved = JSON.parse(event.newValue)
        if (saved && typeof saved === 'object') delete saved.isAdminAuthenticated
        setState((current) => ({ ...current, ...saved }))
      } catch (error) {
        console.error('Could not sync restaurant demo data from another tab.', error)
      }
    }

    window.addEventListener('storage', syncFromOtherTab)
    return () => window.removeEventListener('storage', syncFromOtherTab)
  }, [])

  const actions = useMemo(
    () => ({
      setCustomer(customer) {
        setState((current) => ({ ...current, customer }))
      },
      async saveRestaurantProfile(restaurantProfile) {
        if (supabaseConfigured) {
          if (staffRole !== 'admin') {
            throw new Error('Restaurant administrator access is required to save these details.')
          }
          const savedProfile = await saveRemoteRestaurantProfile(restaurantProfile)
          setRemoteRestaurantProfile(savedProfile)
          return
        }
        setState((current) => ({ ...current, restaurantProfile }))
      },
      addToCart(dish, options, quantity = 1) {
        if (supabaseConfigured && authUser?.id && !staffRole) {
          void recordRemoteCustomerActivity({
            eventType: 'cart_item_added',
            productId: dish.id,
            quantity,
          }).catch((error) => console.error('Could not record the customer cart activity.', error))
        }
        setState((current) => {
          const cartKey = JSON.stringify({
            dishId: dish.id,
            size: options.size,
            extras: options.extras,
            instructions: options.instructions,
          })
          const existing = current.cart.find((item) => item.cartKey === cartKey)

          if (existing) {
            return {
              ...current,
              cart: current.cart.map((item) =>
                item.cartKey === cartKey
                  ? { ...item, quantity: item.quantity + quantity }
                  : item,
              ),
            }
          }

          return {
            ...current,
            cart: [
              ...current.cart,
              {
                id: makeId('CART'),
                cartKey,
                dishId: dish.id,
                name: dish.name,
                category: dish.category,
                image: dish.image,
                unitPrice: options.unitPrice,
                quantity,
                options: {
                  size: options.size,
                  extras: options.extras,
                  instructions: options.instructions,
                },
              },
            ],
          }
        })
      },
      updateCartQuantity(itemId, quantity) {
        const item = state.cart.find((cartItem) => cartItem.id === itemId)
        if (item && supabaseConfigured && authUser?.id && !staffRole) {
          void recordRemoteCustomerActivity({
            eventType: quantity <= 0 ? 'cart_item_removed' : 'cart_quantity_updated',
            productId: item.dishId,
            quantity: quantity > 0 ? quantity : item.quantity,
          }).catch((error) => console.error('Could not record the customer cart activity.', error))
        }
        setState((current) => ({
          ...current,
          cart: current.cart
            .map((item) => (item.id === itemId ? { ...item, quantity } : item))
            .filter((item) => item.quantity > 0),
        }))
      },
      removeFromCart(itemId) {
        const item = state.cart.find((cartItem) => cartItem.id === itemId)
        if (item && supabaseConfigured && authUser?.id && !staffRole) {
          void recordRemoteCustomerActivity({
            eventType: 'cart_item_removed',
            productId: item.dishId,
            quantity: item.quantity,
          }).catch((error) => console.error('Could not record the customer cart activity.', error))
        }
        setState((current) => ({
          ...current,
          cart: current.cart.filter((item) => item.id !== itemId),
        }))
      },
      async placeOrder() {
        if (!state.cart.length || !state.customer.name.trim()) return null
        const activeTables = supabaseConfigured ? remoteTables : state.tables
        if (!state.customer.tableVerified || !findActiveTable(activeTables, state.customer.tableId)) {
          throw new Error('Your table could not be verified. Please identify an active table before placing an order.')
        }

        if (supabaseConfigured) {
          if (!authUser?.id) throw new Error('Your secure session is not ready yet. Please try again.')
          const placedOrder = await createRemoteOrder({
            tableId: state.customer.tableId,
            customerName: state.customer.name.trim(),
            items: state.cart,
          })
          setRemoteOrders((current) => [placedOrder, ...current.filter((order) => order.id !== placedOrder.id)])
          setState((current) => ({ ...current, cart: [] }))
          return placedOrder
        }

        const subtotal = state.cart.reduce(
            (sum, item) => sum + item.unitPrice * item.quantity,
            0,
          )
        const totals = calculateOrderTotals(subtotal)
        const placedOrder = {
          id: makeId('ORD'),
          tableId: state.customer.tableId,
          customerName: state.customer.name.trim(),
          items: state.cart.map(({ cartKey, ...item }) => ({
            ...item,
            category:
              item.category ||
              state.menu.find((dish) => dish.id === item.dishId)?.category ||
              'Other',
          })),
          discount: 0,
          ...totals,
          status: 'Received',
          paymentStatus: 'Unpaid',
          createdAt: new Date().toISOString(),
          statusHistory: [{ status: 'Received', at: new Date().toISOString() }],
        }

        setState((current) => ({
          ...current,
          orders: [placedOrder, ...current.orders],
          cart: [],
        }))

        return placedOrder
      },
      async updateOrderStatus(orderId, status) {
        if (supabaseConfigured) {
          await updateRemoteOrderStatus(orderId, status)
          setRemoteOrders((current) => current.map((order) =>
            order.id === orderId
              ? {
                  ...order,
                  status,
                  statusHistory: [...order.statusHistory, { status, at: new Date().toISOString(), staffId: authUser?.id }],
                }
              : order,
          ))
          return
        }
        setState((current) => ({
          ...current,
          orders: current.orders.map((order) =>
            order.id === orderId
              ? {
                  ...order,
                  status,
                  statusHistory: [
                    ...order.statusHistory,
                    { status, at: new Date().toISOString() },
                  ],
                }
              : order,
          ),
        }))
      },
      async signInStaff(email, password) {
        if (!supabaseConfigured) {
          throw new Error(supabaseConfigurationError || 'Staff sign-in requires configured Supabase authentication.')
        }
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        const { data, error: roleError } = await supabase.rpc('get_restaurant_staff_role')
        if (roleError || !['admin', 'kitchen', 'reception'].includes(data)) {
          const { error: signOutError } = await supabase.auth.signOut()
          if (signOutError) {
            throw new Error(`Staff access could not be verified, and the session could not be ended: ${signOutError.message}`)
          }
          const { error: anonymousError } = await supabase.auth.signInAnonymously()
          if (anonymousError) {
            throw new Error(`This account is not assigned a restaurant staff role. A guest session could not be started: ${anonymousError.message}`)
          }
          if (roleError) throw roleError
          throw new Error('This account is not listed as restaurant staff.')
        }
        setStaffRole(data)
      },
      async registerCustomer({ fullName, email, phone, password }) {
        if (!supabaseConfigured || !authUser?.id) {
          throw new Error('Customer accounts require a configured shared restaurant service.')
        }
        if (authUser.is_anonymous) {
          const { data, error } = await supabase.auth.updateUser({ email, password })
          if (error) throw error
          if (data.user) setAuthUser(data.user)
        } else if (email !== authUser.email) {
          const { data, error } = await supabase.auth.updateUser({ email })
          if (error) throw error
          if (data.user) setAuthUser(data.user)
        }
        const profile = await saveRemoteCustomerProfile({ fullName, email, phone })
        setRemoteCustomerProfile(profile)
        setState((current) => ({
          ...current,
          customer: { ...current.customer, name: profile.full_name },
        }))
        return profile
      },
      async saveCustomerName(fullName) {
        if (!supabaseConfigured || !authUser?.id || staffRole) {
          if (supabaseConfigured) throw new Error('An active customer session is required to save your name.')
          setState((current) => ({
            ...current,
            customer: { ...current.customer, name: fullName.trim() },
          }))
          return null
        }
        const profile = await saveRemoteCustomerName(fullName.trim())
        setRemoteCustomerProfile(profile)
        setState((current) => ({
          ...current,
          customer: { ...current.customer, name: profile.full_name },
        }))
        return profile
      },
      async startTableSession({ tableNumber, customerName, guestCount = 1 }) {
        if (!supabaseConfigured) {
          throw new Error('Table sessions require the configured Supabase backend.')
        }
        const session = await startRemoteTableSession({
          tableNumber,
          customerName,
          guestCount,
        })
        setState((current) => ({
          ...current,
          customer: {
            ...current.customer,
            name: customerName.trim(),
            tableId: tableNumber,
            tableVerified: true,
          },
        }))
        await refreshRemoteTables()
        return session
      },
      async signInCustomer(email, password) {
        if (!supabaseConfigured) {
          throw new Error('Customer accounts require a configured shared restaurant service.')
        }
        const { data, error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        if (!data.user || data.user.is_anonymous) {
          throw new Error('Use an email and password registered for a customer account.')
        }
        const profile = await fetchCustomerProfile(data.user.id)
        setRemoteCustomerProfile(profile)
        if (profile) {
          if (profile.is_active) {
            await recordRemoteCustomerActivity({ eventType: 'customer_signed_in' })
          }
          setState((current) => ({
            ...current,
            customer: { ...current.customer, name: profile.full_name },
          }))
        }
        return profile
      },
      async signOutCustomer() {
        if (!supabaseConfigured) return
        const { error } = await supabase.auth.signOut()
        if (error) throw error
        const { error: anonymousError } = await supabase.auth.signInAnonymously()
        if (anonymousError) throw anonymousError
        setRemoteCustomerProfile(null)
        setState((current) => ({
          ...current,
          customer: { ...current.customer, name: '', tableId: '', tableVerified: false },
          cart: [],
        }))
      },
      async recordCustomerActivity(eventType, options = {}) {
        if (!supabaseConfigured || !authUser?.id || staffRole) return
        await recordRemoteCustomerActivity({ eventType, ...options })
      },
      async setCustomerAccountStatus(customerId, isActive) {
        if (!supabaseConfigured || !['admin', 'reception'].includes(staffRole)) {
          throw new Error('Administrator or reception access is required to change this customer account.')
        }
        return setRemoteCustomerStatus(customerId, isActive)
      },
      async updateCustomerContact(customerId, fullName, phone) {
        if (!supabaseConfigured || !['admin', 'reception'].includes(staffRole)) {
          throw new Error('Administrator or reception access is required to edit customer details.')
        }
        return updateRemoteCustomerContact({ customerId, fullName, phone })
      },
      async signOutStaff() {
        if (!supabaseConfigured) return
        const { error } = await supabase.auth.signOut()
        if (error) throw error
        const { error: anonymousError } = await supabase.auth.signInAnonymously()
        if (anonymousError) throw anonymousError
      },
      async sendOrderMessage(orderId, body) {
        if (!supabaseConfigured || !authUser?.id) {
          throw new Error('Order chat requires a configured shared restaurant service.')
        }
        return insertOrderMessage({ orderId, senderId: authUser.id, body })
      },
      async markOrderMessagesRead(orderId) {
        if (!supabaseConfigured) return
        await markRemoteMessagesRead(orderId)
      },
      async loadMessageSummaries() {
        if (!supabaseConfigured || !staffRole) return []
        return fetchMessageSummaries()
      },
      async refreshOrders() {
        if (!supabaseConfigured) return state.orders
        return refreshRemoteOrders()
      },
      async refreshTables() {
        if (!supabaseConfigured) return state.tables
        return refreshRemoteTables()
      },
      async markOrderPaid(orderId) {
        if (supabaseConfigured) {
          await recordRemotePayment(orderId)
          setRemoteOrders((current) => current.map((order) =>
            order.id === orderId ? { ...order, paymentStatus: 'Paid' } : order,
          ))
          return
        }
        setState((current) => ({
          ...current,
          orders: current.orders.map((order) =>
            order.id === orderId ? { ...order, paymentStatus: 'Paid' } : order,
          ),
        }))
      },
      async saveMenuItem(dish) {
        const menuItem = { ...dish, id: dish.id || makeId('DISH') }
        if (supabaseConfigured) {
          if (staffRole !== 'admin') {
            throw new Error('Restaurant administrator access is required to change the menu.')
          }
          const savedMenuItem = await saveRemoteMenuItem(menuItem)
          setRemoteMenu((current) => {
            const exists = current.some((item) => item.id === savedMenuItem.id)
            return exists
              ? current.map((item) => (item.id === savedMenuItem.id ? savedMenuItem : item))
              : [savedMenuItem, ...current]
          })
          return
        }
        setState((current) => {
          const exists = current.menu.some((item) => item.id === menuItem.id)
          return {
            ...current,
            menu: exists
              ? current.menu.map((item) => (item.id === menuItem.id ? menuItem : item))
              : [menuItem, ...current.menu],
          }
        })
      },
      async deleteMenuItem(dishId) {
        if (supabaseConfigured) {
          if (staffRole !== 'admin') {
            throw new Error('Restaurant administrator access is required to remove menu items.')
          }
          await deleteRemoteMenuItem(dishId)
          setRemoteMenu((current) => current.filter((dish) => dish.id !== dishId))
          return
        }
        setState((current) => ({
          ...current,
          menu: current.menu.filter((dish) => dish.id !== dishId),
        }))
      },
      resetDemoData() {
        setState((current) => ({
          ...freshState(),
          restaurantProfile: current.restaurantProfile,
        }))
      },
    }),
    [state, remoteTables, authUser, staffRole, refreshRemoteOrders],
  )

  const value = useMemo(() => ({
    ...state,
    customer: supabaseConfigured
      ? { ...state.customer, name: remoteCustomerProfile?.full_name || '' }
      : state.customer,
    tables: supabaseConfigured ? remoteTables : state.tables,
    orders: supabaseConfigured ? remoteOrders : state.orders,
    menu: supabaseConfigured ? remoteMenu : state.menu,
    restaurantProfile: supabaseConfigured ? remoteRestaurantProfile : state.restaurantProfile,
    customerProfile: supabaseConfigured ? remoteCustomerProfile : null,
    isAdminAuthenticated: Boolean(supabaseConfigured && ['admin', 'kitchen', 'reception'].includes(staffRole)),
    backend: {
      ...backend,
      configured: supabaseConfigured,
      userId: authUser?.id || null,
      staffRole,
      customerAuthenticated: Boolean(authUser && !authUser.is_anonymous && !staffRole),
      customerActive: remoteCustomerProfile?.is_active ?? true,
    },
    actions,
  }), [state, remoteOrders, remoteTables, remoteMenu, remoteRestaurantProfile, remoteCustomerProfile, staffRole, authUser?.id, authUser?.is_anonymous, backend, actions])
  return (
    <RestaurantContext.Provider value={value}>
      {children}
      {storageError && <div className="storage-warning" role="alert">{storageError}</div>}
    </RestaurantContext.Provider>
  )
}

export function useRestaurant() {
  const context = useContext(RestaurantContext)
  if (!context) throw new Error('useRestaurant must be used within RestaurantProvider.')
  return context
}
