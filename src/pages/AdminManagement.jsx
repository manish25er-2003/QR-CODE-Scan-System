import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  ArrowUp,
  CalendarDays,
  Check,
  ChefHat,
  Clock3,
  CircleDollarSign,
  Edit3,
  Eye,
  FileText,
  ImagePlus,
  Mail,
  MessageCircle,
  Plus,
  Phone,
  Search,
  Settings,
  Trash2,
  UserCheck,
  UserRound,
  UserX,
  UsersRound,
  Utensils,
} from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { categories, defaultCustomizationOptions } from '../data/restaurantData.js'
import { historicalSalesOrders } from '../data/historicalSalesData.js'
import { useRestaurant } from '../context/RestaurantContext.jsx'
import { getStaffHomePath } from '../utils/adminAccess.js'
import OrderChat from '../components/OrderChat.jsx'
import {
  fetchCustomerActivity,
  fetchCustomerActivitySummaries,
  fetchCustomerAuditLog,
  fetchCustomerProfile,
  fetchCustomerProfiles,
  fetchMessageSummaries,
  supabase,
} from '../lib/supabase.js'
import {
  EmptyState,
  ConfirmDialog,
  FoodImage,
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  Modal,
  PageHeader,
  RestaurantLogo,
  StatusBadge,
  useToast,
} from '../components/common.jsx'
import {
  deduplicateOrders,
  formatDateKey,
  getCategorySales,
  getDailySales,
  getEligibleOrders,
  getItemSales,
  getMonthlySales,
  getPresetDateRange,
  summarizeOrders,
} from '../utils/salesAnalytics.js'

function DishEditor({ dish, onClose, onSave }) {
  const notify = useToast()
  const [form, setForm] = useState(() => dish
    ? {
        ...dish,
        prepTimeMinutes: dish.prepTimeMinutes ?? '',
        customizations: (dish.customizations || defaultCustomizationOptions).map((option) => ({ ...option })),
      }
    : {
        name: '',
        category: 'Pizza',
        description: '',
        ingredients: '',
        price: '',
        prepTimeMinutes: '',
        rating: 4.8,
        vegetarian: true,
        bestseller: false,
        available: true,
        image: '',
        customizations: defaultCustomizationOptions.map((option) => ({ ...option })),
      })
  const [error, setError] = useState('')
  const [warning, setWarning] = useState(false)
  const [saving, setSaving] = useState(false)

  function showWarning(message) {
    setWarning(true)
    setError(message)
    notify(message, 'warning')
  }

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function updateCustomization(index, field, value) {
    setForm((current) => ({
      ...current,
      customizations: current.customizations.map((option, optionIndex) =>
        optionIndex === index ? { ...option, [field]: value } : option,
      ),
    }))
  }

  function uploadImage(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      showWarning('Choose an image file to upload.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      showWarning('Please choose an image smaller than 2 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        update('image', reader.result)
        setWarning(false)
        setError('')
        notify('Food photo loaded successfully.', 'success')
      }
    }
    reader.onerror = () => {
      setWarning(false)
      setError('The selected image could not be read.')
      notify('The selected image could not be read.', 'error')
    }
    reader.readAsDataURL(file)
  }

  async function submit(event) {
    event.preventDefault()
    setWarning(false)
    if (!form.image) {
      showWarning('Add an image URL or upload a food photo.')
      return
    }
    const customizations = form.customizations
      .filter((option) => option.name.trim() || String(option.price) !== '')
    if (customizations.some((option) => !option.name.trim() || !Number.isFinite(Number(option.price)) || Number(option.price) < 0)) {
      showWarning('Complete each add-on name and enter a price of ₹0 or more.')
      return
    }
    const normalizedNames = customizations.map((option) => option.name.trim().toLocaleLowerCase())
    if (new Set(normalizedNames).size !== normalizedNames.length) {
      showWarning('Each add-on must have a different name.')
      return
    }
    if (customizations.length > 12) {
      showWarning('Add up to 12 optional add-ons for one dish.')
      return
    }

    setSaving(true)
    setError('')
    try {
      await onSave({
        ...form,
        price: Number(form.price),
        prepTimeMinutes: form.prepTimeMinutes === '' ? null : Number(form.prepTimeMinutes),
        rating: Number(form.rating),
        customizations: customizations.map((option) => ({
          name: option.name.trim(),
          price: Number(option.price),
        })),
      })
    } catch (saveError) {
      console.error('Could not save this menu item.', saveError)
      const message = saveError.message || 'This dish could not be saved. Please try again.'
      setError(message)
      notify(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={dish ? 'Edit menu item' : 'Add a dish'} description="Add the details guests need to choose this dish." onClose={onClose} className="editor-modal">
      <form className="dish-editor-form" onSubmit={submit}>
        <div className="form-grid">
          <label className="field-label">Food name<input required maxLength={70} value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="e.g. Garden herb pasta" /></label>
          <label className="field-label">Menu category<select value={form.category} onChange={(event) => update('category', event.target.value)}>{categories.slice(1).map((item) => <option key={item}>{item}</option>)}</select><small>Choose the closest match for this dish.</small></label>
          <label className="field-label field-span-two">Guest-facing description<textarea required rows="2" maxLength="180" value={form.description} onChange={(event) => update('description', event.target.value)} placeholder="Describe the main ingredients and flavor in one sentence." /><small>Keep it clear and appetizing (up to 180 characters).</small></label>
          <label className="field-label">Price (₹)<input required type="number" min="0" step="0.01" value={form.price} onChange={(event) => update('price', event.target.value)} placeholder="e.g. 250" /><small>Enter your actual price. No minimum amount is required.</small></label>
          <label className="field-label">Preparation time (minutes)<input type="number" min="1" max="240" step="1" value={form.prepTimeMinutes ?? ''} onChange={(event) => update('prepTimeMinutes', event.target.value)} placeholder="Optional, e.g. 15" /><small>Leave blank if you do not want to show an estimate.</small></label>
          <label className="field-label field-span-two">Ingredients<input value={form.ingredients} onChange={(event) => update('ingredients', event.target.value)} placeholder="e.g. tomatoes, basil, mozzarella" /><small>List the key ingredients guests may want to know.</small></label>
          <label className="field-label field-span-two">Food image URL<input value={form.image?.startsWith('data:') ? '' : form.image || ''} onChange={(event) => update('image', event.target.value)} placeholder="Paste an image URL, or choose a photo below." /></label>
          <label className="image-upload-control field-span-two"><ImagePlus size={17} /><span>Upload a food photo (maximum 2 MB)</span><input type="file" accept="image/*" onChange={uploadImage} /></label>
          {form.image && <FoodImage className="dish-editor-preview field-span-two" src={form.image} alt="Dish preview" />}
        </div>
        <div className="editor-toggles">
          <label><input type="checkbox" checked={form.vegetarian} onChange={(event) => update('vegetarian', event.target.checked)} /> Vegetarian dish</label>
          <label><input type="checkbox" checked={form.bestseller} onChange={(event) => update('bestseller', event.target.checked)} /> Mark as a guest favourite</label>
          <label><input type="checkbox" checked={form.available} onChange={(event) => update('available', event.target.checked)} /> Available to order</label>
        </div>
        <section className="dish-customization-editor" aria-labelledby="dish-customization-heading">
          <div className="dish-customization-heading">
            <div><h3 id="dish-customization-heading">Optional add-ons</h3><p>Guests can choose up to three add-ons. Leave the list empty if this dish has none.</p></div>
            <button className="button button-secondary" type="button" disabled={form.customizations.length >= 12} onClick={() => update('customizations', [...form.customizations, { name: '', price: '' }])}><Plus size={15} /> Add option</button>
          </div>
          {form.customizations.map((option, index) => (
            <div className="dish-customization-row" key={`customization-${index}`}>
              <label className="field-label">Add-on name<input value={option.name} onChange={(event) => updateCustomization(index, 'name', event.target.value)} placeholder="e.g. Extra avocado" maxLength={50} /></label>
              <label className="field-label">Extra price (₹)<input type="number" min="0" step="0.01" value={option.price} onChange={(event) => updateCustomization(index, 'price', event.target.value)} placeholder="0" /></label>
              <button className="icon-button danger-icon" type="button" aria-label={`Remove add-on ${option.name || index + 1}`} onClick={() => update('customizations', form.customizations.filter((_, optionIndex) => optionIndex !== index))}><Trash2 size={16} /></button>
            </div>
          ))}
        </section>
        {error && <p className={warning ? 'form-warning' : 'form-error'} role={warning ? 'status' : 'alert'}>{error}</p>}
        <div className="modal-actions"><button className="button button-secondary" type="button" onClick={onClose} disabled={saving}>Cancel</button><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : dish ? 'Save changes' : 'Add dish'} {!saving && <ArrowRight size={16} />}</button></div>
      </form>
    </Modal>
  )
}

export function AdminMenuPage() {
  const { menu, actions, backend } = useRestaurant()
  const notify = useToast()
  const [editingDish, setEditingDish] = useState(undefined)
  const [deletingDish, setDeletingDish] = useState(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All categories')
  const [menuError, setMenuError] = useState('')
  const [savingAvailability, setSavingAvailability] = useState('')
  const [removingDish, setRemovingDish] = useState(false)
  const canManageMenu = !backend.configured || backend.staffRole === 'admin'
  const filtered = menu.filter((dish) =>
    (category === 'All categories' || dish.category === category) &&
    `${dish.name} ${dish.description}`.toLowerCase().includes(search.toLowerCase()),
  )

  async function save(dish) {
    await actions.saveMenuItem(dish)
    notify(editingDish ? 'Food item updated successfully.' : 'Food item added successfully.', 'success')
    setEditingDish(undefined)
  }

  async function toggleAvailability(dish) {
    setMenuError('')
    setSavingAvailability(dish.id)
    try {
      await actions.saveMenuItem({ ...dish, available: !dish.available })
      notify(`${dish.name} is now ${dish.available ? 'unavailable' : 'available'}.`, 'success')
    } catch (error) {
      console.error(`Could not update availability for ${dish.name}.`, error)
      const message = error.message || `Could not update ${dish.name}.`
      setMenuError(message)
      notify(message, 'error')
    } finally {
      setSavingAvailability('')
    }
  }

  async function removeDish() {
    if (removingDish || !deletingDish) return
    setMenuError('')
    setRemovingDish(true)
    try {
      await actions.deleteMenuItem(deletingDish.id)
      notify(`${deletingDish.name} was removed from the menu.`, 'success')
      setDeletingDish(null)
    } catch (error) {
      console.error(`Could not remove ${deletingDish.name}.`, error)
      const message = error.message || `Could not remove ${deletingDish.name}.`
      setMenuError(message)
      notify(message, 'error')
    } finally {
      setRemovingDish(false)
    }
  }

  return (
    <div className="admin-page">
      <PageHeader eyebrow="KITCHEN CATALOGUE" title="Food menu" description={`${menu.length} dishes · Update prices, photos, preparation details and availability.`} action={<button className="button button-primary" type="button" disabled={!canManageMenu} onClick={() => { setMenuError(''); setEditingDish(null) }}><Plus size={17} /> Add a dish</button>} />
      {backend.configured && !canManageMenu && <div className="backend-notice" role="status">Only restaurant administrators can change menu items. Ask an administrator to update the menu.</div>}
      {menuError && <p className="form-error" role="alert">{menuError}</p>}
      <div className="table-toolbar">
        <div className="admin-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search menu..." aria-label="Search menu" /></div>
        <select className="filter-select" aria-label="Filter menu category" value={category} onChange={(event) => setCategory(event.target.value)}><option>All categories</option>{categories.slice(1).map((item) => <option key={item}>{item}</option>)}</select>
        <span className="results-count">{filtered.length} items</span>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-data-table menu-data-table">
          <thead><tr><th>Dish</th><th>Category</th><th>Price</th><th>Type</th><th>Availability</th><th>Actions</th></tr></thead>
          <tbody>
            {filtered.map((dish) => (
              <tr key={dish.id}>
                <td><div className="menu-table-dish"><FoodImage src={dish.image} alt="" /><span><strong>{dish.name}</strong><small>{dish.bestseller ? 'Guest favourite' : dish.description}</small></span></div></td>
                <td>{dish.category}<small className="table-subtext">{dish.prepTimeMinutes ? `${dish.prepTimeMinutes} min prep` : 'Prep time not set'}</small></td><td><strong>{formatCurrency(dish.price)}</strong></td>
                <td><span className={`diet-tag ${dish.vegetarian ? 'diet-veg' : 'diet-meat'}`}><i />{dish.vegetarian ? 'Vegetarian' : 'Non-veg'}</span></td>
                <td><button className={`availability-toggle ${dish.available ? 'enabled' : ''}`} type="button" disabled={!canManageMenu || savingAvailability === dish.id} aria-label={`Set ${dish.name} ${dish.available ? 'unavailable' : 'available'}`} onClick={() => void toggleAvailability(dish)}><i />{savingAvailability === dish.id ? 'Saving…' : dish.available ? 'Available' : 'Unavailable'}</button></td>
                <td><div className="row-actions"><button className="icon-button" type="button" disabled={!canManageMenu} aria-label={`Edit ${dish.name}`} onClick={() => { setMenuError(''); setEditingDish(dish) }}><Edit3 size={16} /></button><button className="icon-button danger-icon" type="button" disabled={!canManageMenu} aria-label={`Delete ${dish.name}`} onClick={() => { setMenuError(''); setDeletingDish(dish) }}><Trash2 size={16} /></button></div></td>
              </tr>
            ))}
            {!filtered.length && <tr><td colSpan="6"><EmptyState icon={Search} title="No dishes found" description="Try a different search or category." /></td></tr>}
          </tbody>
        </table>
      </div>
      {editingDish !== undefined && <DishEditor dish={editingDish || undefined} onClose={() => setEditingDish(undefined)} onSave={save} />}
      {deletingDish && <ConfirmDialog title="Remove this dish?" description={`${deletingDish.name} will be removed from the guest menu. Existing order records will remain unchanged.`} confirmLabel={removingDish ? 'Removing…' : 'Remove dish'} confirmDisabled={removingDish} danger onClose={() => { if (!removingDish) setDeletingDish(null) }} onConfirm={() => void removeDish()} />}
    </div>
  )
}

export function AdminCustomersPage() {
  const { orders, backend } = useRestaurant()
  const [search, setSearch] = useState('')
  const [accountFilter, setAccountFilter] = useState('all')
  const [orderFilter, setOrderFilter] = useState('all')
  const [registeredFrom, setRegisteredFrom] = useState('')
  const [registeredTo, setRegisteredTo] = useState('')
  const [profiles, setProfiles] = useState([])
  const [lastActivity, setLastActivity] = useState({})
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    if (!backend.configured || !backend.ready || !['admin', 'reception'].includes(backend.staffRole)) {
      setProfiles([])
      setLastActivity({})
      return undefined
    }

    let active = true
    setLoading(true)
    Promise.all([fetchCustomerProfiles(), fetchCustomerActivitySummaries()])
      .then(([customerProfiles, activitySummaries]) => {
        if (!active) return
        setProfiles(customerProfiles)
        setLastActivity(Object.fromEntries(activitySummaries.map((item) => [item.customer_id, item.last_active_at])))
        setLoadError('')
      })
      .catch((error) => {
        console.error('Could not load customer accounts.', error)
        if (active) setLoadError(error.message || 'Could not load customer accounts.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [backend.configured, backend.ready, backend.staffRole])

  const customerRows = useMemo(() => {
    const profileById = new Map(profiles.map((profile) => [profile.customer_id, profile]))
    const ordersByCustomer = new Map()
    const rowsByKey = new Map()

    orders.forEach((order) => {
      const key = order.customerId
        ? `customer:${order.customerId}`
        : `demo:${order.id}`
      const list = ordersByCustomer.get(key) || []
      list.push(order)
      ordersByCustomer.set(key, list)
    })

    profiles.forEach((profile) => {
      const customerOrders = ordersByCustomer.get(`customer:${profile.customer_id}`) || []
      rowsByKey.set(`customer:${profile.customer_id}`, {
        key: `customer:${profile.customer_id}`,
        customerId: profile.customer_id,
        profile,
        orders: customerOrders,
      })
    })
    ordersByCustomer.forEach((customerOrders, key) => {
      const customerId = customerOrders[0]?.customerId || null
      rowsByKey.set(key, {
        key,
        customerId,
        profile: customerId ? profileById.get(customerId) || null : null,
        orders: customerOrders,
      })
    })

    return [...rowsByKey.values()].map((row) => {
      const latestOrder = [...row.orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0]
      return {
        ...row,
        name: row.profile?.full_name || latestOrder?.customerName || 'Customer',
        email: row.profile?.email || '',
        phone: row.profile?.phone || '',
        registeredAt: row.profile?.registered_at || null,
        active: row.profile && !row.profile.is_guest ? row.profile.is_active : null,
        lastActiveAt: row.customerId ? lastActivity[row.customerId] || null : null,
        latestTable: latestOrder?.tableId || '—',
        orderCount: row.orders.length,
        totalSpend: row.orders.filter((order) => order.status !== 'Cancelled').reduce((sum, order) => sum + order.total, 0),
      }
    }).sort((a, b) => {
      const aDate = a.lastActiveAt || a.registeredAt || a.orders[0]?.createdAt || ''
      const bDate = b.lastActiveAt || b.registeredAt || b.orders[0]?.createdAt || ''
      return new Date(bDate) - new Date(aDate)
    })
  }, [orders, profiles, lastActivity])

  const customers = customerRows.filter((customer) => {
    const query = search.trim().toLowerCase()
    const registrationDate = customer.registeredAt ? customer.registeredAt.slice(0, 10) : ''
    return (!query || `${customer.name} ${customer.email} ${customer.phone} ${customer.customerId || ''}`.toLowerCase().includes(query))
      && (accountFilter === 'all'
        || (accountFilter === 'active' && customer.active === true)
        || (accountFilter === 'inactive' && customer.active === false)
        || (accountFilter === 'guest' && customer.active === null))
      && (orderFilter === 'all' || (orderFilter === 'with-orders' && customer.orderCount > 0) || (orderFilter === 'without-orders' && customer.orderCount === 0))
      && (!registeredFrom || (registrationDate && registrationDate >= registeredFrom))
      && (!registeredTo || (registrationDate && registrationDate <= registeredTo))
  })

  const customerHref = (customer) => customer.customerId
    ? `/admin/customers/${encodeURIComponent(customer.customerId)}`
    : `/admin/customers/${encodeURIComponent(customer.key)}`

  return (
    <div className="admin-page">
      <PageHeader eyebrow="GUEST RELATIONSHIPS" title="Customers" description="Find registered customers and guests linked to recorded orders." />
      {backend.configured && !backend.ready && <div className="backend-notice" role="status">{backend.error || 'Connecting to the customer records…'}</div>}
      {backend.configured && !backend.online && <div className="backend-notice backend-notice-error" role="status">You’re offline. Customer records may be stale; account changes and conversations are unavailable.</div>}
      {backend.configured && !backend.staffRole && backend.ready && <div className="backend-notice backend-notice-error" role="alert">Staff access is required to view customer records.</div>}
      {!backend.configured && <div className="backend-notice">Local demo mode has order records only. Registration, private customer activity, and shared account status require Supabase.</div>}
      {loadError && <div className="backend-notice backend-notice-error" role="alert">{loadError}</div>}
      <div className="customer-summary-strip"><span className="summary-strip-icon"><UsersRound size={18} /></span><div><strong>{backend.configured ? profiles.filter((profile) => !profile.is_guest).length : 0} registered accounts</strong><small>{backend.configured ? 'Customer profiles in this restaurant' : 'Registration requires the shared service'}</small></div><span className="customer-summary-divider" /><div><strong>{orders.length} order records</strong><small>{orders.reduce((sum, order) => sum + order.items.length, 0)} ordered dishes</small></div></div>
      <div className="table-toolbar customer-filter-toolbar">
        <div className="admin-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email, phone or ID" aria-label="Search customers" /></div>
        <select className="filter-select" value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)} aria-label="Filter customer account status"><option value="all">All account types</option><option value="active">Active accounts</option><option value="inactive">Inactive accounts</option><option value="guest">Guest / not registered</option></select>
        <select className="filter-select" value={orderFilter} onChange={(event) => setOrderFilter(event.target.value)} aria-label="Filter customers by orders"><option value="all">All order history</option><option value="with-orders">With orders</option><option value="without-orders">Without orders</option></select>
        <label className="customer-date-filter">Registered after<input type="date" value={registeredFrom} onChange={(event) => setRegisteredFrom(event.target.value)} /></label>
        <label className="customer-date-filter">Registered before<input type="date" value={registeredTo} onChange={(event) => setRegisteredTo(event.target.value)} /></label>
        <span className="results-count">{customers.length} customers</span>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-data-table">
          <thead><tr><th>Customer</th><th>Contact</th><th>Registered</th><th>Account</th><th>Orders</th><th>Total sales</th><th>Last activity</th><th>Latest table</th><th>Profile</th></tr></thead>
          <tbody>
            {customers.map((customer) => <tr key={customer.key}>
              <td><Link className="customer-name-cell customer-profile-link" to={customerHref(customer)}><span className="guest-initial">{customer.name.charAt(0).toUpperCase()}</span><strong>{customer.name}</strong></Link></td>
              <td><div className="customer-contact-cell">{customer.email ? <span><Mail size={14} />{customer.email}</span> : <small>Email not provided</small>}{customer.phone ? <span><Phone size={14} />{customer.phone}</span> : null}</div></td>
              <td>{customer.registeredAt ? formatDate(customer.registeredAt) : 'Not recorded'}</td>
              <td><StatusBadge status={customer.active === true ? 'Active' : customer.active === false ? 'Inactive' : 'Guest'} /></td>
              <td>{customer.orderCount}</td><td><strong>{formatCurrency(customer.totalSpend)}</strong></td>
              <td>{customer.lastActiveAt ? formatDate(customer.lastActiveAt) : 'No activity recorded'}</td><td>{customer.latestTable}</td>
              <td><Link className="button button-secondary customer-view-button" to={customerHref(customer)}>View</Link></td>
            </tr>)}
            {!customers.length && <tr><td colSpan="9"><EmptyState icon={Search} title={loading ? 'Loading customer records' : 'No customers found'} description={loading ? 'Customer details are being securely loaded.' : 'Try a different search or filter. Guest activity is not shown unless it can be linked to a recorded order.'} /></td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const activityLabels = {
  customer_registered: 'Customer registered',
  customer_signed_in: 'Signed in to customer account',
  menu_opened: 'Opened the menu',
  product_viewed: 'Viewed a food item',
  cart_item_added: 'Added an item to cart',
  cart_item_removed: 'Removed an item from cart',
  cart_quantity_updated: 'Updated item quantity',
  checkout_started: 'Started checkout',
  order_placed: 'Placed an order',
  order_status_changed: 'Order status updated',
  payment_recorded: 'Payment recorded',
  order_tracking_opened: 'Opened order tracking',
  customer_message_sent: 'Sent a restaurant message',
}

function countUnreadMessages(messages, staffId) {
  const unread = {}
  messages.forEach((message) => {
    if (message.sender_id !== staffId && !message.read_at) {
      unread[message.order_id] = (unread[message.order_id] || 0) + 1
    }
  })
  return unread
}

function activityDescription(activity, orders, menu) {
  const product = menu.find((dish) => dish.id === activity.related_product_id)
  const order = orders.find((item) => item.id === activity.related_order_id)
  const detail = activity.details || {}
  const parts = []
  if (product || detail.product_name) parts.push(product?.name || detail.product_name)
  if (order) parts.push(`${order.id} · ${order.tableId}`)
  if (detail.quantity) parts.push(`Quantity: ${detail.quantity}`)
  if (detail.status) parts.push(`Status: ${detail.status}`)
  if (detail.payment_status) parts.push(`Payment: ${detail.payment_status}`)
  return parts.join(' · ')
}

export function AdminCustomerDetailPage() {
  const { customerId: routeCustomerId } = useParams()
  const customerId = decodeURIComponent(routeCustomerId || '')
  const { orders, menu, backend, actions } = useRestaurant()
  const notify = useToast()
  const [profile, setProfile] = useState(null)
  const [activity, setActivity] = useState([])
  const [auditLog, setAuditLog] = useState([])
  const [unreadByOrder, setUnreadByOrder] = useState({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [activityType, setActivityType] = useState('all')
  const [activityFrom, setActivityFrom] = useState('')
  const [activityTo, setActivityTo] = useState('')
  const [pendingStatus, setPendingStatus] = useState(null)
  const [savingStatus, setSavingStatus] = useState(false)
  const [editingContact, setEditingContact] = useState(false)
  const [contactName, setContactName] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [savingContact, setSavingContact] = useState(false)
  const [actionError, setActionError] = useState('')
  const [chatOrder, setChatOrder] = useState(null)
  const isDemoOrder = customerId.startsWith('demo:')
  const demoOrderId = isDemoOrder ? customerId.slice(5) : ''
  const customerOrders = useMemo(() => isDemoOrder
    ? orders.filter((order) => order.id === demoOrderId)
    : orders.filter((order) => order.customerId === customerId),
  [orders, isDemoOrder, demoOrderId, customerId])
  const latestOrder = [...customerOrders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0]
  const canManageAccount = ['admin', 'reception'].includes(backend.staffRole)
  const isCustomerUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(customerId)

  useEffect(() => {
    if (!backend.configured || !backend.ready || !backend.staffRole) {
      if (!backend.configured) {
        const order = orders.find((item) => item.id === demoOrderId)
        setProfile(order ? { full_name: order.customerName, customer_id: null, is_active: null } : null)
        setActivity([])
        setAuditLog([])
        setLoading(false)
      }
      return undefined
    }
    if (!customerId) return undefined

    let active = true
    setLoading(true)
    if (!isCustomerUuid) {
      setProfile(null)
      setActivity([])
      setAuditLog([])
      setUnreadByOrder({})
      setLoading(false)
      return undefined
    }
    const requests = [
      fetchCustomerProfile(customerId),
      fetchCustomerActivity(customerId),
      fetchCustomerAuditLog(customerId),
      fetchMessageSummaries(),
    ]
    Promise.all(requests)
      .then(([customerProfile, customerActivity, customerAuditLog, messages]) => {
        if (!active) return
        setProfile(customerProfile)
        setActivity(customerActivity)
        setAuditLog(customerAuditLog)
        setUnreadByOrder(countUnreadMessages(messages, backend.userId))
        setLoadError('')
      })
      .catch((error) => {
        console.error(`Could not load customer ${customerId}.`, error)
        if (active) setLoadError(error.message || 'Could not load this customer profile.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [backend.configured, backend.ready, backend.staffRole, backend.userId, customerId, demoOrderId, orders, isCustomerUuid])

  useEffect(() => {
    if (!supabase || !backend.staffRole || !customerId || isDemoOrder) return undefined
    let active = true
    const refresh = () => {
      Promise.all([fetchCustomerActivity(customerId), fetchCustomerAuditLog(customerId), fetchCustomerProfile(customerId), fetchMessageSummaries()])
        .then(([nextActivity, nextAudit, nextProfile, messages]) => {
          if (!active) return
          setActivity(nextActivity)
          setAuditLog(nextAudit)
          setProfile(nextProfile)
          setUnreadByOrder(countUnreadMessages(messages, backend.userId))
        })
        .catch((error) => {
          console.error(`Could not refresh customer ${customerId}.`, error)
          if (active) setLoadError(error.message || 'Could not refresh customer activity.')
        })
    }
    const channel = supabase
      .channel(`customer-history-${customerId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customer_activity', filter: `customer_id=eq.${customerId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customer_admin_audit_log', filter: `customer_id=eq.${customerId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_messages' }, refresh)
      .subscribe()
    return () => {
      active = false
      void supabase.removeChannel(channel)
    }
  }, [backend.staffRole, backend.userId, customerId, isDemoOrder])

  const orderTotal = customerOrders.filter((order) => order.status !== 'Cancelled').reduce((sum, order) => sum + order.total, 0)
  const collected = customerOrders.filter((order) => order.paymentStatus === 'Paid').reduce((sum, order) => sum + order.total, 0)
  const outstanding = customerOrders.filter((order) => order.paymentStatus !== 'Paid' && order.status !== 'Cancelled').reduce((sum, order) => sum + order.total, 0)
  const completed = customerOrders.filter((order) => order.status === 'Served').length
  const cancelled = customerOrders.filter((order) => order.status === 'Cancelled').length
  const pending = customerOrders.filter((order) => ['Received', 'Confirmed', 'Preparing', 'Ready'].includes(order.status)).length
  const filteredActivity = activity.filter((item) => {
    const date = item.created_at.slice(0, 10)
    return (activityType === 'all' || item.event_type === activityType)
      && (!activityFrom || date >= activityFrom)
      && (!activityTo || date <= activityTo)
  })
  const timeline = [
    ...filteredActivity.map((item) => ({ ...item, kind: 'activity' })),
    ...auditLog.map((item) => ({ ...item, kind: 'audit', event_type: 'account_status_changed', created_at: item.created_at })),
  ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))

  async function changeAccountStatus() {
    if (!profile?.customer_id || pendingStatus === null) return
    setSavingStatus(true)
    setActionError('')
    try {
      const updated = await actions.setCustomerAccountStatus(profile.customer_id, pendingStatus)
      setProfile(updated)
      setPendingStatus(null)
      notify(`Customer account ${pendingStatus ? 'activated' : 'deactivated'}.`, 'success')
      try {
        setAuditLog(await fetchCustomerAuditLog(profile.customer_id))
      } catch (error) {
        console.error(`Could not refresh the audit history for ${profile.customer_id}.`, error)
        notify('Account status was updated, but its audit history could not be refreshed.', 'error')
      }
    } catch (error) {
      console.error(`Could not update customer ${profile.customer_id} account status.`, error)
      const message = error.message || 'Could not update this account.'
      setActionError(message)
      notify(message, 'error')
    } finally {
      setSavingStatus(false)
    }
  }

  async function saveCustomerContact(event) {
    event.preventDefault()
    if (!profile?.customer_id) return
    setSavingContact(true)
    setActionError('')
    try {
      const updated = await actions.updateCustomerContact(profile.customer_id, contactName, contactPhone)
      setProfile(updated)
      setEditingContact(false)
      notify('Customer details saved successfully.', 'success')
      try {
        setAuditLog(await fetchCustomerAuditLog(profile.customer_id))
      } catch (error) {
        console.error(`Could not refresh the audit history for ${profile.customer_id}.`, error)
        notify('Customer details were saved, but the audit history could not be refreshed.', 'error')
      }
    } catch (error) {
      console.error(`Could not edit customer ${profile.customer_id} details.`, error)
      const message = error.message || 'Could not save customer details.'
      setActionError(message)
      notify(message, 'error')
    } finally {
      setSavingContact(false)
    }
  }

  if (loading) return <div className="admin-page"><div className="backend-notice" role="status">Loading customer details…</div></div>
  if (loadError) return <div className="admin-page"><div className="backend-notice backend-notice-error" role="alert">{loadError}</div><Link className="text-link" to="/admin/customers">Back to customers</Link></div>
  if (!profile && !customerOrders.length) return <div className="admin-page"><EmptyState icon={UserRound} title="Customer not found" description="This customer may not exist or you may not have permission to view this profile." action={<Link className="button button-secondary" to="/admin/customers">Back to customers</Link>} /></div>

  const name = profile?.full_name || latestOrder?.customerName || 'Customer'
  return (
    <div className="admin-page admin-customer-detail">
      <PageHeader eyebrow="CUSTOMER PROFILE" title={name} description="Customer details, order and payment history, and recorded activity." action={<Link className="button button-secondary" to="/admin/customers"><ArrowRight size={15} /> All customers</Link>} />
      {backend.configured && !backend.ready && <div className="backend-notice">{backend.error || 'Shared customer service is unavailable.'}</div>}
      {backend.configured && !backend.online && <div className="backend-notice backend-notice-error" role="status">You’re offline. This customer history may be stale, and account updates are unavailable.</div>}
      {actionError && <div className="backend-notice backend-notice-error" role="alert">{actionError}</div>}
      {(!profile?.customer_id || profile?.is_guest) && <div className="backend-notice">This is a guest customer profile. It is linked to a secure anonymous session and has no registered email account.</div>}
      <section className="customer-profile-overview">
        <div className="customer-profile-identity">
          <span className="customer-profile-avatar">{name.charAt(0).toUpperCase()}</span>
          <div><span className="eyebrow">{profile?.customer_id && !profile?.is_guest ? 'REGISTERED CUSTOMER' : 'GUEST CUSTOMER'}</span><h2>{name}</h2><p>{profile?.email || 'Email not provided'}{profile?.phone ? ` · ${profile.phone}` : ''}</p></div>
        </div>
        <div className="customer-profile-fields">
          <span><small>Customer ID</small><strong className="mono-text">{profile?.customer_id || 'Not recorded'}</strong></span>
          <span><small>Registered</small><strong>{profile?.registered_at ? formatDate(profile.registered_at) : 'Not recorded'}</strong></span>
          <span><small>Account status</small><strong>{profile?.customer_id && !profile?.is_guest ? profile.is_active ? 'Active' : 'Inactive' : 'Guest / no account'}</strong></span>
          <span><small>Last recorded activity</small><strong>{activity[0]?.created_at ? formatDate(activity[0].created_at) : 'No activity recorded'}</strong></span>
        </div>
        {profile?.customer_id && !profile?.is_guest && canManageAccount && <div className="customer-profile-actions">
          <button className="button button-secondary" type="button" onClick={() => { setContactName(profile.full_name); setContactPhone(profile.phone || ''); setEditingContact(true) }}><Edit3 size={15} /> Edit details</button>
          <button className={`button ${profile.is_active ? 'button-secondary' : 'button-primary'}`} type="button" onClick={() => setPendingStatus(!profile.is_active)}>
            {profile.is_active ? <><UserX size={16} /> Deactivate account</> : <><UserCheck size={16} /> Activate account</>}
          </button>
        </div>}
      </section>

      <section className="customer-metrics-grid" aria-label="Customer order and payment summary">
        <article><span>Total orders</span><strong>{customerOrders.length}</strong></article>
        <article><span>Completed</span><strong>{completed}</strong></article>
        <article><span>Cancelled</span><strong>{cancelled}</strong></article>
        <article><span>Pending</span><strong>{pending}</strong></article>
        <article><span>Order sales</span><strong>{formatCurrency(orderTotal)}</strong><small>Excludes cancelled orders</small></article>
        <article><span>Payments recorded</span><strong>{formatCurrency(collected)}</strong><small>Marked paid by staff; no card processing</small></article>
        <article><span>Outstanding</span><strong>{formatCurrency(outstanding)}</strong><small>Unpaid, non-cancelled orders</small></article>
      </section>

      <section className="admin-card customer-detail-section">
        <div className="card-heading"><div><span className="eyebrow">ORDER HISTORY</span><h2>Orders ({customerOrders.length})</h2><p>Open each order for line items, table, status, and payment details.</p></div></div>
        {customerOrders.length ? <div className="customer-history-list">{[...customerOrders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map((order) => (
          <details className="customer-history-order" key={order.id}>
            <summary><span><strong>{order.id}</strong><small>{formatDate(order.createdAt)} · {order.tableId} · {order.items.length} dishes</small></span><StatusBadge status={order.status} /><StatusBadge status={order.paymentStatus} /><strong>{formatCurrency(order.total)}</strong></summary>
            <div className="customer-history-order-body">
              <div className="customer-history-items">{order.items.map((item) => <div key={item.id}><span>{item.quantity} × {item.name}{(item.options?.extras?.length || item.options?.instructions) && <small className="customer-order-item-note">{[item.options?.size, ...(item.options?.extras || []), item.options?.instructions].filter(Boolean).join(' · ')}</small>}</span><strong>{formatCurrency(item.unitPrice * item.quantity)}</strong></div>)}</div>
              <div className="customer-history-order-meta"><span>Subtotal {formatCurrency(order.subtotal)}</span><span>Tax {formatCurrency(order.tax)}</span><span>Service {formatCurrency(order.serviceCharge)}</span><span>Discount {formatCurrency(order.discount || 0)}</span><span>Payment {order.paymentStatus}</span><span>Status {order.status}</span></div>
              {order.statusHistory?.length > 0 && <div className="customer-order-status-history"><strong>Status history</strong>{order.statusHistory.map((entry, index) => <span key={`${entry.status}-${entry.at}-${index}`}>{entry.status} · {formatDate(entry.at)}</span>)}</div>}
              <button className="button button-secondary" type="button" onClick={() => setChatOrder(order)}><MessageCircle size={15} /> Order conversation{unreadByOrder[order.id] > 0 ? ` · ${unreadByOrder[order.id]} unread` : ''}</button>
            </div>
          </details>
        ))}</div> : <EmptyState icon={FileText} title="No orders yet" description="Orders linked to this customer will appear here." />}
      </section>

      <section className="admin-card customer-detail-section customer-activity-section">
        <div className="card-heading"><div><span className="eyebrow">RECORDED CUSTOMER EVENTS</span><h2>Activity timeline</h2><p>Events are recorded from the application and shown newest first. No activity is inferred.</p></div></div>
        {!backend.configured && <div className="backend-notice">Persistent activity tracking is not available in local demo mode.</div>}
        <div className="customer-activity-filters">
          <select className="filter-select" aria-label="Filter activity type" value={activityType} onChange={(event) => setActivityType(event.target.value)}><option value="all">All activity</option>{Object.entries(activityLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select>
          <label className="customer-date-filter">From<input type="date" value={activityFrom} onChange={(event) => setActivityFrom(event.target.value)} /></label>
          <label className="customer-date-filter">To<input type="date" value={activityTo} onChange={(event) => setActivityTo(event.target.value)} /></label>
        </div>
        {timeline.length ? <ol className="customer-activity-timeline">{timeline.map((item) => {
          const label = item.kind === 'audit'
            ? item.action === 'account_status_changed'
              ? `Account ${item.updated_values?.is_active ? 'activated' : 'deactivated'} by staff`
              : 'Customer details edited by staff'
            : item.event_type === 'order_status_changed' && item.details?.status === 'Cancelled'
              ? 'Order cancelled'
              : activityLabels[item.event_type] || 'Customer activity'
          const description = item.kind === 'audit'
            ? item.action === 'account_status_changed'
              ? `Staff ID ${item.admin_id} · Previous: ${item.previous_values?.is_active ? 'active' : 'inactive'} · Updated: ${item.updated_values?.is_active ? 'active' : 'inactive'}`
              : `Staff ID ${item.admin_id} · Name: ${item.previous_values?.full_name || '—'} → ${item.updated_values?.full_name || '—'} · Phone: ${item.previous_values?.phone || 'not provided'} → ${item.updated_values?.phone || 'not provided'}`
            : activityDescription(item, customerOrders, menu)
          return <li key={`${item.kind}-${item.id}`}><span className="customer-activity-marker" /><div><strong>{label}</strong>{description && <p>{description}</p>}<time>{formatDate(item.created_at)}</time></div></li>
        })}</ol> : <EmptyState icon={Clock3} title="No recorded activity" description="Only events actually recorded by the application appear here. Past actions are not backfilled or guessed." />}
      </section>
      {pendingStatus !== null && <ConfirmDialog
        title={`${pendingStatus ? 'Activate' : 'Deactivate'} this customer account?`}
        description={pendingStatus ? 'The customer will be able to access their account and place new orders again.' : 'This prevents the customer from accessing their order history, sending messages, and placing new orders. Existing order records will remain.'}
        confirmLabel={savingStatus ? 'Saving…' : pendingStatus ? 'Activate account' : 'Deactivate account'}
        confirmDisabled={savingStatus}
        danger={!pendingStatus}
        onClose={() => { if (!savingStatus) setPendingStatus(null) }}
        onConfirm={() => void changeAccountStatus()}
      />}
      {editingContact && <Modal title="Edit customer details" description="Customer email is managed by their sign-in and cannot be changed here. Name and phone edits are recorded in the staff audit log." onClose={() => { if (!savingContact) setEditingContact(false) }} className="profile-sheet">
        <form className="customer-profile-form" onSubmit={(event) => void saveCustomerContact(event)}>
          <label className="field-label" htmlFor="admin-customer-name">Full name<input id="admin-customer-name" required minLength={2} maxLength={120} value={contactName} onChange={(event) => setContactName(event.target.value)} /></label>
          <label className="field-label" htmlFor="admin-customer-phone">Phone number <span className="field-optional">(optional)</span><input id="admin-customer-phone" type="tel" maxLength={40} value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} /></label>
          <button className="button button-primary button-wide" type="submit" disabled={savingContact}>{savingContact ? 'Saving…' : 'Save customer details'} <Check size={16} /></button>
        </form>
      </Modal>}
      {chatOrder && <OrderChat order={chatOrder} onClose={() => setChatOrder(null)} />}
    </div>
  )
}

export function AdminBillingPage() {
  const { orders, actions, backend } = useRestaurant()
  const notify = useToast()
  const [paymentFilter, setPaymentFilter] = useState('All payments')
  const [search, setSearch] = useState('')
  const [paymentError, setPaymentError] = useState('')
  const [savingPaymentId, setSavingPaymentId] = useState('')
  const invoices = orders.filter((order) =>
    (paymentFilter === 'All payments' || order.paymentStatus === paymentFilter) &&
    `${order.id} ${order.customerName} ${order.tableId}`.toLowerCase().includes(search.toLowerCase()),
  )

  async function markAsPaid(orderId) {
    if (savingPaymentId) return
    setPaymentError('')
    setSavingPaymentId(orderId)
    try {
      await actions.markOrderPaid(orderId)
      notify('Payment recorded successfully.', 'success')
    } catch (error) {
      console.error(`Could not record payment for ${orderId}.`, error)
      const message = error.message || 'Could not record this payment.'
      setPaymentError(message)
      notify(message, 'error')
    } finally {
      setSavingPaymentId('')
    }
  }

  return (
    <div className="admin-page">
      <PageHeader eyebrow="INVOICES & SETTLEMENTS" title="Billing" description="Review guest invoices, print receipts, and record payments." action={<span className="billing-total"><CircleDollarSign size={17} />{formatCurrency(orders.reduce((sum, order) => sum + order.total, 0))} billed</span>} />
      <div className="table-toolbar"><div className="admin-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search invoices..." aria-label="Search invoices" /></div><select className="filter-select" value={paymentFilter} onChange={(event) => setPaymentFilter(event.target.value)} aria-label="Filter payment status"><option>All payments</option><option>Paid</option><option>Unpaid</option></select><span className="results-count">{invoices.length} invoices</span></div>
      <div className="admin-table-wrap">
        <table className="admin-data-table billing-table">
          <thead><tr><th>Invoice</th><th>Guest</th><th>Table</th><th>Order details</th><th>Order date</th><th>Subtotal</th><th>Tax &amp; service</th><th>Total</th><th>Payment</th><th>Actions</th></tr></thead>
          <tbody>
            {invoices.map((order) => <tr key={order.id}><td><strong className="mono-text">INV-{order.id.replace('ORD-', '')}</strong><small className="table-subtext">{order.id}</small></td><td>{order.customerName}</td><td>{order.tableId}</td><td><div className="billing-items-cell"><FoodImage src={order.items[0]?.image} alt="" /><span><strong>{order.items[0]?.name || 'No items'}</strong><small>{order.items.reduce((sum, item) => sum + item.quantity, 0)} items · {order.items.length} dishes</small></span></div></td><td>{formatDate(order.createdAt)}</td><td>{formatCurrency(order.subtotal)}</td><td>{formatCurrency(order.tax + order.serviceCharge)}</td><td><strong>{formatCurrency(order.total)}</strong></td><td><StatusBadge status={order.paymentStatus} /></td><td><div className="row-actions"><Link className="icon-button" to={`/bill/${order.id}`} target="_blank" rel="noreferrer" aria-label={`View invoice ${order.id}`}><Eye size={16} /></Link><button className="icon-button" type="button" onClick={() => window.open(`/bill/${order.id}?print=1`, '_blank', 'noopener,noreferrer')} aria-label={`Print invoice ${order.id}`}><FileText size={16} /></button>{order.paymentStatus !== 'Paid' && <button className="mark-paid-button" type="button" disabled={Boolean(savingPaymentId)} onClick={() => void markAsPaid(order.id)}><Check size={14} /> {savingPaymentId === order.id ? 'Saving…' : 'Paid'}</button>}</div></td></tr>)}
            {!invoices.length && <tr><td colSpan="10"><EmptyState icon={FileText} title="No matching invoices" description="Try another payment filter or search." /></td></tr>}
          </tbody>
        </table>
      </div>
      {paymentError && <p className="form-error" role="alert">{paymentError}</p>}
      <p className="demo-disclaimer">{backend.configured ? 'Payment status is recorded on the server by authorized reception/admin staff; this does not process a card payment.' : 'Demo only: payment updates are stored in this browser and do not process a real transaction.'}</p>
    </div>
  )
}

export function AdminReportsPage() {
  const { orders, menu, backend } = useRestaurant()
  const [period, setPeriod] = useState('day')
  const reportRows = useMemo(() => {
    const dayCount = period === 'day' ? 1 : period === 'month' ? 30 : 7
    const days = Array.from({ length: dayCount }, (_, index) => {
      const date = new Date()
      date.setDate(date.getDate() - (dayCount - 1 - index))
      return {
        date,
        label: period === 'month'
          ? date.toLocaleDateString('en-US', { day: 'numeric' })
          : date.toLocaleDateString('en-US', { weekday: 'short' }),
        revenue: 0,
        orders: 0,
      }
    })
    orders.forEach((order) => {
      const orderDate = new Date(order.createdAt)
      const day = days.find((entry) => entry.date.toDateString() === orderDate.toDateString())
      if (day && order.status !== 'Cancelled') {
        day.revenue += order.total
        day.orders += 1
      }
    })
    return days
  }, [orders, period])
  const categorySales = useMemo(() => {
    const byName = new Map(menu.map((dish) => [dish.name, dish.category]))
    const values = new Map()
    const start = new Date()
    start.setDate(start.getDate() - (period === 'day' ? 0 : period === 'month' ? 29 : 6))
    start.setHours(0, 0, 0, 0)
    orders.filter((order) => order.status !== 'Cancelled' && new Date(order.createdAt) >= start).forEach((order) => order.items.forEach((item) => {
        const category = byName.get(item.name) || 'Other'
        values.set(category, (values.get(category) || 0) + item.unitPrice * item.quantity)
      }))
    return [...values.entries()].map(([name, value]) => ({ name, value }))
  }, [menu, orders, period])
  const bestsellers = useMemo(() => {
    const values = new Map()
    const start = new Date()
    start.setDate(start.getDate() - (period === 'day' ? 0 : period === 'month' ? 29 : 6))
    start.setHours(0, 0, 0, 0)
    orders.filter((order) => order.status !== 'Cancelled' && new Date(order.createdAt) >= start).forEach((order) => order.items.forEach((item) => values.set(item.name, (values.get(item.name) || 0) + item.quantity)))
    return [...values.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, quantity]) => {
      const dish = menu.find((item) => item.name === name)
      return { name, quantity, image: dish?.image || '', category: dish?.category || 'Menu item' }
    })
  }, [orders, period])
  const revenueTotal = reportRows.reduce((sum, day) => sum + day.revenue, 0)
  const orderTotal = reportRows.reduce((sum, day) => sum + day.orders, 0)
  const reportDayKeys = new Set(reportRows.map((day) => day.date.toDateString()))
  const reportOrders = [...orders]
    .filter((order) => order.status !== 'Cancelled' && reportDayKeys.has(new Date(order.createdAt).toDateString()))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 6)
  const periodLabel = period === 'day' ? 'today' : period === 'month' ? 'this month' : 'this week'

  return (
    <div className="admin-page">
      <PageHeader eyebrow="A CLEAR LOOK AT SERVICE" title="Today's Sales" description={`A quick snapshot of revenue and guest favourites for ${period === 'day' ? 'today' : period === 'month' ? 'this month' : 'this week'}.`} action={<select className="filter-select" aria-label="Report period" value={period} onChange={(event) => setPeriod(event.target.value)}><option value="day">Today</option><option value="week">This week</option><option value="month">This month</option></select>} />
      <div className="report-kpi-grid"><article><span>Revenue {periodLabel}</span><strong>{formatCurrency(revenueTotal)}</strong><small><ArrowUp size={13} /> From recorded orders</small></article><article><span>Orders {periodLabel}</span><strong>{orderTotal}</strong><small>{backend.configured ? 'Recorded guest orders' : 'Includes sample and new orders'}</small></article><article><span>Average order value</span><strong>{formatCurrency(orderTotal ? revenueTotal / orderTotal : 0)}</strong><small>Subtotal, tax &amp; service</small></article><article><span>Best day</span><strong>{reportRows.reduce((best, day) => day.revenue > best.revenue ? day : best, { label: '—', revenue: 0 }).label}</strong><small>By recorded revenue</small></article></div>
      <div className="reports-chart-grid">
        <article className="admin-card report-revenue-card"><div className="card-heading"><div><span className="eyebrow">DAILY PERFORMANCE</span><h2>Revenue by day</h2></div></div><div className="chart-wrap report-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={reportRows} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}><CartesianGrid stroke="#edf0f3" strokeDasharray="3 5" vertical={false} /><XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 13 }} /><YAxis tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 12 }} tickFormatter={formatCompactCurrency} /><Tooltip formatter={(value) => [formatCurrency(value), 'Revenue']} contentStyle={{ borderRadius: 10, border: '1px solid #e8edf2' }} /><Bar dataKey="revenue" fill="#2FAE43" radius={[5, 5, 0, 0]} maxBarSize={34} /></BarChart></ResponsiveContainer></div></article>
        <article className="admin-card category-sales-card">
          <div className="card-heading">
            <div>
              <span className="eyebrow">MENU MIX</span>
              <h2>Category sales</h2>
            </div>
          </div>
          <div className="category-chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={categorySales} dataKey="value" nameKey="name" innerRadius={56} outerRadius={78} paddingAngle={3} stroke="none">
                  {categorySales.map((item, index) => (
                    <Cell key={item.name} fill={['#2FAE43', '#4b8f77', '#7393b3', '#d2ab67', '#a88dba', '#d77768', '#8fa5a3'][index % 7]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => formatCurrency(value)} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="category-legend">
            {categorySales.map((item, index) => (
              <span key={item.name}>
                <i style={{ backgroundColor: ['#2FAE43', '#4b8f77', '#7393b3', '#d2ab67', '#a88dba', '#d77768', '#8fa5a3'][index % 7] }} />
                {item.name}
                <b>{formatCurrency(item.value)}</b>
              </span>
            ))}
          </div>
        </article>
      </div>
      <article className="admin-card report-bestsellers">
        <div className="card-heading">
          <div>
            <span className="eyebrow">GUEST FAVOURITES</span>
            <h2>Bestselling dishes</h2>
            <p>Most-ordered dishes {periodLabel}.</p>
          </div>
        </div>
        {bestsellers.length ? (
          <div className="bestseller-list">
            {bestsellers.map((item, index) => (
              <div key={item.name}>
                <FoodImage src={item.image} alt={item.name} />
                <span className="bestseller-number">{index + 1}</span>
                <span className="bestseller-name">
                  <strong>{item.name}</strong>
                  <small>{item.category}</small>
                </span>
                <span className="bestseller-track">
                  <i style={{ width: `${Math.max(14, (item.quantity / bestsellers[0].quantity) * 100)}%` }} />
                </span>
                <b>{item.quantity} sold</b>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={Utensils} title="No sales yet" description="Dish performance will appear as orders come in." />
        )}
      </article>
      <section className="admin-card today-orders-section">
        <div className="card-heading">
          <div><span className="eyebrow">ORDER DETAIL</span><h2>Recent sales {periodLabel}</h2><p>Guest orders with table, dishes, quantities and final totals.</p></div>
          <Link className="text-link" to="/admin/sales-history">Full sales history <ArrowRight size={15} /></Link>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-data-table today-orders-table">
            <thead><tr><th>Order</th><th>Guest &amp; table</th><th>Dish</th><th>Qty</th><th>Order total</th><th>Status</th></tr></thead>
            <tbody>
              {reportOrders.map((order) => {
                const item = order.items[0]
                const quantity = order.items.reduce((sum, line) => sum + line.quantity, 0)
                return (
                  <tr key={order.id}>
                    <td><strong className="mono-text">{order.id}</strong><small className="table-subtext">{formatDate(order.createdAt, { dateStyle: undefined, timeStyle: 'short' })}</small></td>
                    <td><strong>{order.customerName}</strong><small className="table-subtext">{order.tableId}</small></td>
                    <td><div className="menu-table-dish"><FoodImage src={item?.image} alt="" /><span><strong>{item?.name || 'No items'}</strong><small>{order.items.length > 1 ? `+ ${order.items.length - 1} more dishes` : item?.category}</small></span></div></td>
                    <td>{quantity} items</td>
                    <td><strong>{formatCurrency(order.total)}</strong></td>
                    <td><StatusBadge status={order.status} /></td>
                  </tr>
                )
              })}
              {!reportOrders.length && <tr><td colSpan="6"><EmptyState icon={FileText} title="No sales in this period" description="Recorded guest orders will appear here." /></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

export function AdminReportsCenterPage() {
  const { orders, menu, backend } = useRestaurant()
  const [period, setPeriod] = useState('thisMonth')
  const range = useMemo(() => getPresetDateRange(period), [period])
  const allOrders = useMemo(
    () => deduplicateOrders(backend.configured ? orders : [...orders, ...historicalSalesOrders]),
    [orders, backend.configured],
  )
  const reportOrders = useMemo(
    () => getEligibleOrders(allOrders, range),
    [allOrders, range],
  )
  const summary = useMemo(() => summarizeOrders(reportOrders), [reportOrders])
  const itemRows = useMemo(
    () => getItemSales(reportOrders, menu).sort((a, b) => b.revenue - a.revenue),
    [reportOrders, menu],
  )
  const categoryRows = useMemo(
    () => getCategorySales(reportOrders, menu),
    [reportOrders, menu],
  )
  const chartRows = useMemo(() => {
    const rows = period === 'thisYear'
      ? getMonthlySales(reportOrders, new Date().getFullYear()).map((month) => ({
          label: month.label,
          revenue: month.totalRevenue,
        }))
      : getDailySales(reportOrders, range).map((day) => ({
          label: formatDateKey(day.dateKey, { month: 'short', day: 'numeric' }),
          revenue: day.revenue,
        }))
    return rows
  }, [period, reportOrders, range])
  const periodLabel = {
    today: 'Today',
    last7: 'Last 7 days',
    thisMonth: 'This month',
    thisYear: 'This year',
  }[period]
  const reportColors = ['#2FAE43', '#4b8f77', '#7393b3', '#d2ab67', '#a88dba', '#d77768', '#8fa5a3']

  return (
    <div className="admin-page">
      <PageHeader
        eyebrow="RESTAURANT PERFORMANCE"
        title="Reports"
        description="A clear view of sales, menu performance and payments across your chosen period."
        action={
          <label className="report-period-control">
            <CalendarDays size={17} />
            <select className="filter-select" value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Report period">
              <option value="today">Today</option>
              <option value="last7">Last 7 days</option>
              <option value="thisMonth">This month</option>
              <option value="thisYear">This year</option>
            </select>
          </label>
        }
      />
      <section className="report-kpi-grid" aria-label={`${periodLabel} performance summary`}>
        <article><span>Sales revenue</span><strong>{formatCurrency(summary.totalRevenue)}</strong><small>Net of recorded refunds</small></article>
        <article><span>Orders placed</span><strong>{summary.totalOrders.toLocaleString()}</strong><small>Cancelled orders excluded</small></article>
        <article><span>Items sold</span><strong>{summary.totalItemsSold.toLocaleString()}</strong><small>Across guest orders</small></article>
        <article><span>Payments pending</span><strong>{formatCurrency(summary.pendingPayments)}</strong><small>Unpaid guest bills</small></article>
      </section>
      <section className="reports-chart-grid report-center-charts">
        <article className="admin-card report-revenue-card">
          <div className="card-heading"><div><span className="eyebrow">{periodLabel.toUpperCase()}</span><h2>{period === 'thisYear' ? 'Monthly revenue' : 'Revenue by day'}</h2><p>{range.label}</p></div></div>
          <div className="chart-wrap report-chart">
            {chartRows.some((day) => day.revenue > 0) ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartRows} margin={{ top: 12, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="#edf0f3" strokeDasharray="3 5" vertical={false} />
                  <XAxis dataKey="label" interval={chartRows.length > 14 ? Math.ceil(chartRows.length / 10) : 0} tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 13 }} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 12 }} tickFormatter={formatCompactCurrency} />
                  <Tooltip formatter={(value) => [formatCurrency(value), 'Revenue']} contentStyle={{ borderRadius: 10, border: '1px solid #e8edf2' }} />
                  <Bar dataKey="revenue" fill="#2FAE43" radius={[5, 5, 0, 0]} maxBarSize={34} />
                </BarChart>
              </ResponsiveContainer>
            ) : <EmptyState icon={CircleDollarSign} title="No sales in this period" description="Revenue will appear here as orders are recorded." />}
          </div>
        </article>
        <article className="admin-card report-center-category">
          <div className="card-heading"><div><span className="eyebrow">MENU MIX</span><h2>Sales by category</h2><p>Food and drink revenue by menu group.</p></div></div>
          {categoryRows.length ? (
            <>
              <div className="category-chart-wrap">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={categoryRows} dataKey="value" nameKey="name" innerRadius={58} outerRadius={84} paddingAngle={3} stroke="none">
                      {categoryRows.map((item, index) => <Cell key={item.name} fill={reportColors[index % reportColors.length]} />)}
                    </Pie>
                    <Tooltip formatter={(value) => formatCurrency(value)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="category-legend">{categoryRows.map((item, index) => <span key={item.name}><i style={{ backgroundColor: reportColors[index % reportColors.length] }} />{item.name}<b>{formatCurrency(item.value)}</b></span>)}</div>
            </>
          ) : <EmptyState icon={Utensils} title="No category sales yet" description="Category totals appear when dishes are ordered." />}
        </article>
      </section>
      <section className="admin-card report-center-items">
        <div className="card-heading">
          <div><span className="eyebrow">ITEM PERFORMANCE</span><h2>Food item sales</h2><p>Quantity sold, average item price and revenue for {periodLabel.toLowerCase()}.</p></div>
          <Link className="text-link" to="/admin/sales-history">Open sales history <ArrowRight size={15} /></Link>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-data-table report-items-table">
            <thead><tr><th>Food item</th><th>Category</th><th>Quantity</th><th>Average item price</th><th>Total revenue</th><th>Orders</th></tr></thead>
            <tbody>
              {itemRows.map((item) => (
                <tr key={item.key}>
                  <td><div className="menu-table-dish"><FoodImage src={item.image} alt="" /><span><strong>{item.name}</strong><small>{item.priceVaries ? 'Weighted historical average' : 'Recorded order price'}</small></span></div></td>
                  <td>{item.category}</td><td>{item.quantity.toLocaleString()}</td><td>{formatCurrency(item.unitPrice)}</td><td><strong>{formatCurrency(item.revenue)}</strong></td><td>{item.orderCount.toLocaleString()}</td>
                </tr>
              ))}
              {!itemRows.length && <tr><td colSpan="6"><EmptyState icon={Utensils} title="No item sales in this period" description="Try a different report period." /></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

export function AdminSettingsPage() {
  const { actions, restaurantProfile, backend } = useRestaurant()
  const notify = useToast()
  const [confirmReset, setConfirmReset] = useState(false)
  const [settings, setSettings] = useState(restaurantProfile)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const canManageSettings = !backend.configured || backend.staffRole === 'admin'

  useEffect(() => {
    setSettings(restaurantProfile)
  }, [restaurantProfile])

  async function saveSettings(event) {
    event.preventDefault()
    setSaving(true)
    setSaveError('')
    try {
      await actions.saveRestaurantProfile(settings)
      notify(backend.configured ? 'Restaurant details saved successfully.' : 'Restaurant details saved in this browser.', 'success')
    } catch (error) {
      console.error('Could not save restaurant details.', error)
      const message = error.message || 'Restaurant details could not be saved.'
      setSaveError(message)
      notify(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="admin-page">
      <PageHeader eyebrow="YOUR WORKSPACE" title="Settings" description="Manage the details guests see and restore the demo data when needed." />
      {backend.configured && !canManageSettings && <div className="backend-notice" role="status">Only restaurant administrators can change restaurant details. Ask an administrator to update them.</div>}
      <div className="settings-layout">
        <nav className="settings-nav"><a className="active" href="#restaurant-details"><ChefHat size={17} />Restaurant details</a><a href="#demo-data"><Settings size={17} />Demo data</a></nav>
        <div className="settings-panels">
          <form id="restaurant-details" className="admin-card settings-card" onSubmit={saveSettings}>
            <div className="card-heading"><div><span className="eyebrow">PUBLIC PROFILE</span><h2>Restaurant details</h2></div></div>
            <p className="settings-description">These details appear on guest receipts and your QR menu.</p>
            <div className="settings-form-grid">
              {[
                ['name', 'Restaurant name', 'text', 'Name shown to guests'],
                ['address', 'Restaurant address', 'text', 'Street, city, and postal code'],
                ['email', 'Contact email', 'email', 'For guest enquiries'],
                ['phone', 'Phone number', 'tel', 'Include the area or country code'],
                ['openingHours', 'Opening hours', 'text', 'e.g. 11:00 AM–10:00 PM'],
              ].map(([key, label, type, placeholder]) => (
                <label className="field-label" key={key}>{label}
                  <input required type={type} value={settings[key] || ''} placeholder={placeholder} onChange={(event) => setSettings((current) => ({ ...current, [key]: event.target.value }))} />
                </label>
              ))}
            </div>
            {saveError && <p className="form-error" role="alert">{saveError}</p>}
            <div className="settings-save-row">
              <button className="button button-primary" type="submit" disabled={saving || !canManageSettings}>{saving ? 'Saving…' : 'Save restaurant details'} {!saving && <ArrowRight size={15} />}</button>
            </div>
          </form>
          <section id="demo-data" className="admin-card reset-card"><div className="reset-icon"><Settings size={19} /></div><div><h2>Restore demo data</h2><p>Reset this browser’s sample orders, menu and customer information. This does not change restaurant details or shared Supabase orders.</p><button className="button button-secondary" type="button" onClick={() => setConfirmReset(true)}>Reset sample data</button></div></section>
          <div className="settings-info"><span className="live-dot" /><p><strong>{backend.configured ? 'Shared restaurant service' : 'Local demo mode'}</strong><br />{backend.configured ? 'Restaurant profile and menu changes are saved in Supabase for authorized staff.' : 'Menu, profile, and demo orders are stored in this browser only.'}</p></div>
        </div>
      </div>
      {confirmReset && <ConfirmDialog title="Restore the original sample?" description="This clears the current menu changes, cart and demo orders in this browser." confirmLabel="Restore sample data" danger onClose={() => setConfirmReset(false)} onConfirm={() => { actions.resetDemoData(); setConfirmReset(false); notify('Sample data restored in this browser.', 'success') }} />}
    </div>
  )
}

export function AdminLoginPage() {
  const { actions, isAdminAuthenticated, restaurantProfile, backend } = useRestaurant()
  const notify = useToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [warning, setWarning] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  if (isAdminAuthenticated) return <Navigate to={getStaffHomePath(backend.staffRole)} replace />

  async function submit(event) {
    event.preventDefault()
    if (!email.trim() || !password.trim()) {
      setWarning(true)
      const message = 'Enter an email and password to continue.'
      setError(message)
      notify(message, 'warning')
      return
    }
    setSubmitting(true)
    setWarning(false)
    setError('')
    try {
      await actions.signInStaff(email.trim(), password)
      notify('Staff sign-in successful.', 'success')
    } catch (signInError) {
      console.error('Staff sign-in failed.', signInError)
      const message = signInError.code === 'invalid_credentials'
        || /invalid login credentials/i.test(signInError.message || '')
        ? 'Incorrect email or password. Please try again.'
        : signInError.message || 'Staff sign-in failed. Check your credentials and try again.'
      setWarning(false)
      setError(message)
      notify(message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-aside">
        <Link className="customer-brand" to="/"><RestaurantLogo /><span className="brand-copy"><strong>{restaurantProfile.name}</strong><small>Kitchen &amp; dining</small></span></Link>
        <div className="login-aside-content"><span className="hero-kicker"><span /> RESTAURANT WORKSPACE</span><h1>Good service<br /><em>starts here.</em></h1><p>One calm place to keep the dining room, kitchen, and guests in sync.</p><div className="login-aside-metric"><span className="login-metric-icon"><Utensils size={18} /></span><span><strong>Thoughtful hospitality</strong><small>Every detail, looked after.</small></span></div></div>
        <span className="login-aside-foot">TABLE &amp; THYME · RESTAURANT CONSOLE</span>
      </div>
      <div className="login-form-side"><form className="login-form" onSubmit={submit}><span className="eyebrow">STAFF ACCESS</span><h2>Welcome back</h2><p>Sign in to open your restaurant console.</p>{!backend.configured && <div className="login-config-notice" role="status"><strong>Supabase authentication is not configured for this build.</strong><br />{backend.error || 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local or your hosting build settings, then restart or rebuild.'}</div>}<label className="field-label" htmlFor="admin-email">Email address<input id="admin-email" name="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><label className="field-label" htmlFor="admin-password">Password<input id="admin-password" name="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>{error && <p className={warning ? 'form-warning' : 'form-error'} role={warning ? 'status' : 'alert'}>{error}</p>}<button className="button button-primary button-wide" type="submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in to dashboard'} <ArrowRight size={17} /></button><div className="login-demo-note"><span className="live-dot" /><span><strong>{backend.configured ? 'Secure staff access' : 'Setup required'}</strong><br />{backend.configured ? 'Use a staff account created in Supabase.' : 'Set the public project URL and anon/publishable key. No service-role key belongs in this app.'}</span></div><Link to="/" className="back-to-menu"><ArrowRight size={14} /> Return to guest menu</Link></form></div>
    </div>
  )
}
