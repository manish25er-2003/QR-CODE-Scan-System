import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChefHat,
  ClipboardList,
  Clock3,
  Flame,
  Leaf,
  Minus,
  MessageCircle,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Table2,
  Trash2,
  Utensils,
  UsersRound,
  X,
} from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { categories, defaultCustomizationOptions } from '../data/restaurantData.js'
import { useRestaurant } from '../context/RestaurantContext.jsx'
import { calculateOrderTotals } from '../utils/pricing.js'
import OrderChat from '../components/OrderChat.jsx'
import {
  cancelRemoteReservation,
  createRemoteReservation,
  fetchCustomerTableAvailability,
  fetchCustomerReservations,
  fetchOrderMessages,
  supabase,
} from '../lib/supabase.js'
import {
  EmptyState,
  FoodImage,
  formatCurrency,
  formatDate,
  Modal,
  PageHeader,
  RestaurantLogo,
  StatusBadge,
  useToast,
} from '../components/common.jsx'

function FoodCard({ dish, onSelect }) {
  return (
    <article className="food-card">
      <button className="food-card-photo" type="button" onClick={() => onSelect(dish)} aria-label={`View ${dish.name}`}>
        <FoodImage src={dish.image} alt={dish.name} />
        {dish.bestseller && <span className="food-ribbon"><Flame size={13} /> Guest favourite</span>}
        <span className={`food-type-dot ${dish.vegetarian ? 'is-veg' : 'is-non-veg'}`} title={dish.vegetarian ? 'Vegetarian' : 'Non-vegetarian'} />
      </button>
      <div className="food-card-content">
        <div className="food-card-title-row">
          <h3>{dish.name}</h3>
          <span className="food-rating"><Star size={13} fill="currentColor" /> {dish.rating}</span>
        </div>
        <p>{dish.description}</p>
        <div className="food-card-bottom">
          <strong>{formatCurrency(dish.price)}</strong>
          <button className="add-food-button" type="button" aria-label={`Customize ${dish.name}`} onClick={() => onSelect(dish)}>
            <Plus size={17} />
          </button>
        </div>
      </div>
    </article>
  )
}

function DishModal({ dish, onClose }) {
  const { actions } = useRestaurant()
  const notify = useToast()
  const [size, setSize] = useState('Regular')
  const [extras, setExtras] = useState([])
  const [quantity, setQuantity] = useState(1)
  const [instructions, setInstructions] = useState('')
  const [added, setAdded] = useState(false)
  const extrasList = dish.customizations || defaultCustomizationOptions
  useEffect(() => {
    void actions.recordCustomerActivity('product_viewed', { productId: dish.id }).catch((error) => {
      console.error(`Could not record a view of ${dish.id}.`, error)
    })
  }, [dish.id])
  const unitPrice =
    dish.price +
    (size === 'Large' ? 3 : 0) +
    extrasList.filter((extra) => extras.includes(extra.name)).reduce((sum, extra) => sum + extra.price, 0)

  function toggleExtra(name) {
    setExtras((current) =>
      current.includes(name) ? current.filter((item) => item !== name) : [...current, name],
    )
  }

  function addItem() {
    actions.addToCart(dish, { size, extras, instructions: instructions.trim(), unitPrice }, quantity)
    notify('Item added to your cart.', 'success')
    setAdded(true)
    window.setTimeout(onClose, 450)
  }

  return (
    <Modal title={dish.name} description={dish.category} onClose={onClose} className="dish-modal">
      <div className="dish-detail-layout">
        <FoodImage className="dish-detail-image" src={dish.image} alt={dish.name} />
        <div className="dish-detail-copy">
          <p>{dish.description}</p>
          <p className="dish-ingredients"><strong>Ingredients</strong><br />{dish.ingredients}</p>
          <div className="dish-meta">
            <span className={`food-type-dot ${dish.vegetarian ? 'is-veg' : 'is-non-veg'}`} />
            {dish.vegetarian ? 'Vegetarian' : 'Non-vegetarian'}
            <span className="meta-divider" />
            <Star size={14} fill="currentColor" /> {dish.rating}
          </div>
          <div className="option-group">
            <h3>Choose your size</h3>
            <div className="option-buttons">
              {['Regular', 'Large'].map((option) => (
                <button className={size === option ? 'option-choice selected' : 'option-choice'} type="button" key={option} onClick={() => setSize(option)}>
                  <span>{option}</span><b>{option === 'Large' ? `+ ${formatCurrency(3)}` : 'Included'}</b>
                </button>
              ))}
            </div>
          </div>
          <div className="option-group">
            <h3>Add a little extra</h3>
            {extrasList.map((extra) => (
              <label className="check-option" key={extra.name}>
                <span><input type="checkbox" checked={extras.includes(extra.name)} onChange={() => toggleExtra(extra.name)} />{extra.name}</span>
                <b>+ {formatCurrency(extra.price)}</b>
              </label>
            ))}
          </div>
          <label className="field-label" htmlFor="dish-instructions">Special instructions</label>
          <textarea id="dish-instructions" rows="2" maxLength="160" placeholder="Allergies or preferences? (optional)" value={instructions} onChange={(event) => setInstructions(event.target.value)} />
          <div className="dish-modal-actions">
            <div className="quantity-control">
              <button type="button" aria-label="Decrease quantity" onClick={() => setQuantity(Math.max(1, quantity - 1))}><Minus size={15} /></button>
              <span>{quantity}</span>
              <button type="button" aria-label="Increase quantity" onClick={() => setQuantity(quantity + 1)}><Plus size={15} /></button>
            </div>
            <button type="button" className="button button-primary" onClick={addItem}>
              {added ? <><Check size={17} /> Added to bag</> : <>Add to bag · {formatCurrency(unitPrice * quantity)}</>}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

function CategoryBar({ active, onChange }) {
  return (
    <div className="category-scroller" aria-label="Menu categories">
      {categories.map((category) => (
        <button
          type="button"
          key={category}
          className={`category-tab ${active === category ? 'active' : ''}`}
          onClick={() => onChange(category)}
        >
          {category}
        </button>
      ))}
    </div>
  )
}

export function HomePage() {
  const { menu, customer, customerProfile, backend } = useRestaurant()
  const [selectedDish, setSelectedDish] = useState(null)
  const highlights = menu.filter((dish) => dish.available && dish.bestseller).slice(0, 4)

  return (
    <div className="customer-page home-page">
      {backend.configured && customerProfile?.full_name && customer.tableVerified && (
        <section className="customer-returning-dashboard" aria-label="Your restaurant shortcuts">
          <div className="customer-returning-heading">
            <span className="eyebrow">WELCOME BACK</span>
            <h2>Good to see you, {customerProfile.full_name}.</h2>
          </div>
          <div className="customer-returning-actions">
            <Link to="/reservations"><Table2 size={18} /><span>Check Table Availability</span></Link>
            <Link to="/reservations"><CalendarDays size={18} /><span>Book a Table</span></Link>
            <Link to="/menu"><Utensils size={18} /><span>Order Food</span></Link>
            <Link to="/orders"><ClipboardList size={18} /><span>View My Orders</span></Link>
            <Link to="/reservations"><CalendarDays size={18} /><span>View My Reservations</span></Link>
          </div>
        </section>
      )}
      <section className="home-hero">
        <FoodImage className="home-hero-image" src="https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1800&q=90" alt="Freshly baked artisan pizza with herbs and vegetables" loading="eager" />
        <div className="home-hero-shade" />
        <div className="home-hero-content">
          <span className="hero-kicker"><span /> FRESH FROM OUR KITCHEN</span>
          <h1>Good food,<br /><em>great moments.</em></h1>
          <p>Discover your favourites and order directly from your table. Thoughtful ingredients, honest cooking, and a little something for everyone.</p>
          <div className="hero-actions">
            <Link to="/menu" className="button button-primary">Explore the menu <ArrowRight size={17} /></Link>
            <Link to="/reservations" className="button button-secondary"><CalendarDays size={16} /> Reserve a table</Link>
            <span className="hero-table-label"><span className="table-dot" />{customer.tableVerified ? ` Dining at ${customer.tableId}` : ' Find your table'}</span>
          </div>
        </div>
        <div className="hero-caption"><span>SEASONAL • LOCAL • MADE WITH CARE</span><ArrowDownRight size={17} /></div>
      </section>

      <section className="category-preview">
        <div><span className="eyebrow">A LITTLE OF EVERYTHING</span><h2>Find your craving</h2></div>
        <div className="category-pills">
          {categories.slice(1).map((category) => (
            <Link key={category} to={`/menu?category=${encodeURIComponent(category)}`} className="category-pill">{category}<ArrowRight size={14} /></Link>
          ))}
        </div>
      </section>

      <section className="menu-highlight-section">
        <div className="section-heading-row">
          <div><span className="eyebrow">A FEW HOUSE FAVOURITES</span><h2>Made to be remembered</h2></div>
          <Link className="text-link" to="/menu">View full menu <ArrowRight size={16} /></Link>
        </div>
        <div className="food-grid">
          {highlights.map((dish) => <FoodCard key={dish.id} dish={dish} onSelect={setSelectedDish} />)}
        </div>
      </section>
      <section className="customer-note">
        <span className="note-icon"><Utensils size={21} /></span>
        <div><strong>Good things take a little time.</strong><p>Everything is prepared fresh, just for you. We’ll keep you posted as your order makes its way from our kitchen.</p></div>
        <Link to="/order-tracking" className="text-link">Track your order <ArrowRight size={16} /></Link>
      </section>
      {selectedDish && <DishModal dish={selectedDish} onClose={() => setSelectedDish(null)} />}
    </div>
  )
}

export function MenuPage() {
  const { menu, actions, backend } = useRestaurant()
  const [searchParams, setSearchParams] = useSearchParams()
  const [selectedDish, setSelectedDish] = useState(null)
  const activeCategory = searchParams.get('category') || 'All Items'
  const searchValue = searchParams.get('search') || ''
  const filteredMenu = useMemo(() => {
    const query = searchValue.toLowerCase().trim()
    return menu.filter((dish) => {
      const matchesCategory = activeCategory === 'All Items' || dish.category === activeCategory
      const matchesSearch = !query || `${dish.name} ${dish.description} ${dish.category}`.toLowerCase().includes(query)
      return dish.available && matchesCategory && matchesSearch
    })
  }, [menu, activeCategory, searchValue])

  useEffect(() => {
    if (!backend.userId) return
    void actions.recordCustomerActivity('menu_opened').catch((error) => {
      console.error('Could not record the customer menu visit.', error)
    })
  }, [backend.userId])

  function selectCategory(category) {
    const next = new URLSearchParams(searchParams)
    if (category === 'All Items') next.delete('category')
    else next.set('category', category)
    setSearchParams(next)
  }

  return (
    <div className="customer-page menu-page">
      <div className="menu-page-heading">
        <div><span className="eyebrow">COOKED WITH INTENTION</span><h1>Our menu</h1><p>From the first bite to the last, there’s something worth slowing down for.</p></div>
        <div className="menu-search-box"><Search size={18} /><input aria-label="Search dishes" value={searchValue} placeholder="Find a favourite..." onChange={(event) => {
          const next = new URLSearchParams(searchParams)
          if (event.target.value) next.set('search', event.target.value)
          else next.delete('search')
          setSearchParams(next, { replace: true })
        }} /></div>
      </div>
      <CategoryBar active={activeCategory} onChange={selectCategory} />
      <div className="menu-results-row"><span>{filteredMenu.length} thoughtfully made dishes</span><span><Leaf size={15} /> Vegetarian options marked</span></div>
      {filteredMenu.length ? (
        <div className="food-grid menu-food-grid">
          {filteredMenu.map((dish) => <FoodCard key={dish.id} dish={dish} onSelect={setSelectedDish} />)}
        </div>
      ) : (
        <EmptyState icon={Search} title="Nothing on the menu just yet" description="Try another search or choose a different category." />
      )}
      {selectedDish && <DishModal dish={selectedDish} onClose={() => setSelectedDish(null)} />}
    </div>
  )
}

export function CartPage() {
  const { cart, actions, backend } = useRestaurant()
  const notify = useToast()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [placing, setPlacing] = useState(false)
  useEffect(() => {
    if (!cart.length || !backend.userId) return
    void actions.recordCustomerActivity('checkout_started').catch((error) => {
      console.error('Could not record the customer checkout visit.', error)
    })
  }, [backend.userId, cart.length > 0])
  const { subtotal, tax, serviceCharge: service, total } = calculateOrderTotals(
    cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
  )

  async function placeOrder() {
    if (placing || (backend.configured && (!backend.ready || !backend.online))) return
    setPlacing(true)
    setError('')
    try {
      const order = await actions.placeOrder()
      if (!order) {
        const message = 'Your bag is empty or your guest details are missing. Add an item and try again.'
        setError(message)
        notify(message, 'warning')
        return
      }
      notify('Order placed successfully!', 'success')
      navigate(`/order-tracking?orderId=${encodeURIComponent(order.id)}`)
    } catch (orderError) {
      console.error('Could not place the restaurant order.', orderError)
      const message = orderError.message || 'Unable to place your order. Please try again.'
      setError(message)
      notify(message, 'error')
    } finally {
      setPlacing(false)
    }
  }

  return (
    <div className="customer-page cart-page">
      <PageHeader eyebrow="YOUR TABLE, YOUR ORDER" title="Your bag" description="Take a moment to make sure everything is just right." />
      {cart.length === 0 ? (
        <EmptyState icon={ShoppingBag} title="Your bag is taking a breather" description="Add something delicious from our menu and it’ll show up here." action={<Link className="button button-primary" to="/menu">Explore the menu <ArrowRight size={17} /></Link>} />
      ) : (
        <div className="cart-layout">
          <div className="cart-items-panel">
            <div className="cart-panel-heading"><span>{cart.reduce((sum, item) => sum + item.quantity, 0)} items</span><Link to="/menu" className="text-link"><Plus size={15} /> Add more</Link></div>
            {cart.map((item) => (
              <article className="cart-item" key={item.id}>
                <FoodImage className="cart-item-image" src={item.image} alt={item.name} />
                <div className="cart-item-details">
                  <h3>{item.name}</h3>
                  <p>{item.options.size}{item.options.extras.length ? ` · ${item.options.extras.join(', ')}` : ''}</p>
                  {item.options.instructions && <small>Note: {item.options.instructions}</small>}
                  <strong>{formatCurrency(item.unitPrice)}</strong>
                </div>
                <div className="cart-item-actions">
                  <div className="quantity-control">
                    <button type="button" aria-label={`Decrease ${item.name}`} onClick={() => actions.updateCartQuantity(item.id, item.quantity - 1)}><Minus size={14} /></button>
                    <span>{item.quantity}</span>
                    <button type="button" aria-label={`Increase ${item.name}`} onClick={() => actions.updateCartQuantity(item.id, item.quantity + 1)}><Plus size={14} /></button>
                  </div>
                  <strong>{formatCurrency(item.unitPrice * item.quantity)}</strong>
                  <button className="remove-item" type="button" aria-label={`Remove ${item.name}`} onClick={() => actions.removeFromCart(item.id)}><Trash2 size={16} /></button>
                </div>
              </article>
            ))}
          </div>
          <aside className="order-summary-card">
            <span className="eyebrow">ORDER SUMMARY</span>
            <h2>Almost yours.</h2>
            <div className="summary-line"><span>Subtotal</span><b>{formatCurrency(subtotal)}</b></div>
            <div className="summary-line"><span>Tax <small>(8%)</small></span><b>{formatCurrency(tax)}</b></div>
            <div className="summary-line"><span>Service charge <small>(5%)</small></span><b>{formatCurrency(service)}</b></div>
            <div className="summary-line summary-total"><span>Total</span><b>{formatCurrency(total)}</b></div>
            <p className="summary-note"><ShieldCheck size={15} /> No payment needed until your meal is served.</p>
            {backend.configured && !backend.ready && <p className="backend-notice" role="status">{backend.error || 'Connecting securely to the restaurant…'}</p>}
            {backend.configured && !backend.online && <p className="backend-notice backend-notice-error" role="alert">You’re offline. Reconnect before placing this order.</p>}
            {backend.customerActive === false && <p className="backend-notice backend-notice-error" role="alert">This customer account is inactive. Contact the restaurant for assistance.</p>}
            {!backend.configured && <p className="backend-notice">Local demo mode: this order stays in this browser. Configure Supabase for shared restaurant orders.</p>}
            {error && <p className="form-error">{error}</p>}
            <button className="button button-primary button-wide" type="button" onClick={placeOrder} disabled={placing || backend.customerActive === false || (backend.configured && (!backend.ready || !backend.online))}>{placing ? 'Sending order…' : 'Place your order'} <ArrowRight size={17} /></button>
            <p className="summary-footnote"><Clock3 size={14} /> Your kitchen starts preparing once we receive it.</p>
          </aside>
          <div className="mobile-checkout-bar">
            <span><small>Order total</small><strong>{formatCurrency(total)}</strong></span>
            <button className="button button-primary" type="button" onClick={placeOrder} disabled={placing || backend.customerActive === false || (backend.configured && (!backend.ready || !backend.online))}>{placing ? 'Sending…' : 'Place order'} <ArrowRight size={16} /></button>
          </div>
        </div>
      )}
    </div>
  )
}

const orderSteps = [
  { status: 'Received', title: 'Order received', description: 'Your order has been sent to the restaurant kitchen.', icon: ShoppingBag },
  { status: 'Confirmed', title: 'Confirmed', description: 'Our team has confirmed your order.', icon: Check },
  { status: 'Preparing', title: 'Being prepared', description: 'Your food is being freshly prepared by our kitchen.', icon: ChefHat },
  { status: 'Ready', title: 'Ready to serve', description: 'Your meal is ready and on its way to your table.', icon: Utensils },
  { status: 'Served', title: 'Served', description: 'Enjoy your meal. Thank you for dining with us.', icon: Check },
]

const statusMessages = {
  Received: 'We’ve received your order and the restaurant team is reviewing it.',
  Confirmed: 'Your order is confirmed. The kitchen will begin preparing it shortly.',
  Preparing: 'The kitchen is preparing your food fresh right now.',
  Ready: 'Your order is ready. A team member will bring it to your table.',
  Served: 'Your order has been served. Enjoy your meal!',
  Cancelled: 'This order was cancelled. Contact the restaurant if you need help.',
}

export function CustomerOrdersPage() {
  const { orders, customer, backend } = useRestaurant()
  const customerOrders = useMemo(() => {
    const ownOrders = backend.configured
      ? orders
      : orders.filter((order) => order.customerName === customer.name)
    return [...ownOrders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
  }, [orders, customer.name, backend.configured])

  return (
    <div className="customer-page customer-orders-page">
      <PageHeader eyebrow="YOUR TABLE & THYME VISITS" title="Your orders" description="Follow each order from the kitchen to your table." />
      {backend.configured && backend.loading && <div className="backend-notice" role="status">Connecting to your secure order history…</div>}
      {backend.customerActive === false && <div className="backend-notice backend-notice-error" role="alert">This customer account is inactive. Contact the restaurant for assistance with your account and orders.</div>}
      {backend.error && <div className="backend-notice backend-notice-error" role="alert">{backend.error}</div>}
      {backend.configured && !backend.online && <div className="backend-notice backend-notice-error" role="status">You’re offline. Your saved orders are shown, but live updates are paused.</div>}
      {!backend.configured && <div className="backend-notice">Local demo orders are visible only in this browser. Set up Supabase for private, shared order history.</div>}
      {backend.configured && !backend.ready ? null : customerOrders.length ? (
        <div className="customer-order-list">
          {customerOrders.map((order) => (
            <article className="customer-order-row" key={order.id}>
              <div className="customer-order-info">
                <span className="eyebrow">{order.tableId} · {formatDate(order.createdAt)}</span>
                <h2>{order.id}</h2>
                <p>{order.items.map((item) => `${item.quantity} × ${item.name}`).join(' · ')}</p>
              </div>
              <div className="customer-order-total"><StatusBadge status={order.status} /><strong>{formatCurrency(order.total)}</strong></div>
              <Link className="button button-primary" to={`/order-tracking?orderId=${encodeURIComponent(order.id)}`}>Track order <ArrowRight size={16} /></Link>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState icon={Clock3} title="No orders for this guest yet" description={backend.configured ? 'Orders placed with this secure customer session will be listed here.' : 'Once you place an order in this browser, you can follow it here.'} action={<Link className="button button-primary" to="/menu">Choose something lovely <ArrowRight size={17} /></Link>} />
      )}
    </div>
  )
}

function defaultReservationDateTime() {
  const value = new Date(Date.now() + 60 * 60 * 1000)
  value.setMinutes(Math.ceil(value.getMinutes() / 15) * 15, 0, 0)
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16)
  return { date: local.slice(0, 10), time: local.slice(11, 16) }
}

function localDateInputValue(value = new Date()) {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export function ReservationPage() {
  const { backend, customer, customerProfile, tables, actions } = useRestaurant()
  const notify = useToast()
  const initialTime = useRef(defaultReservationDateTime())
  const requestId = useRef(globalThis.crypto.randomUUID())
  const autoCheckStarted = useRef(false)
  const [date, setDate] = useState(initialTime.current.date)
  const [time, setTime] = useState(initialTime.current.time)
  const [guestCount, setGuestCount] = useState('2')
  const [customerName, setCustomerName] = useState(customer.name || customerProfile?.full_name || '')
  const [tableAvailability, setTableAvailability] = useState([])
  const [reservations, setReservations] = useState([])
  const [selectedTable, setSelectedTable] = useState('')
  const [availabilityChecked, setAvailabilityChecked] = useState(false)
  const [loading, setLoading] = useState(false)
  const [booking, setBooking] = useState(false)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState(null)

  const loadAvailability = useCallback(async () => {
    if (!backend.configured || !backend.ready || !backend.tableManagementReady || !backend.userId) return
    const startsAt = new Date(`${date}T${time}:00`)
    if (Number.isNaN(startsAt.getTime()) || startsAt <= new Date()) {
      setError('Choose a date and time in the future.')
      setTableAvailability([])
      return
    }
    setLoading(true)
    setError('')
    try {
      const result = await fetchCustomerTableAvailability(
        startsAt.toISOString(),
        Number(guestCount),
      )
      setTableAvailability(result)
      setSelectedTable((current) => result.some((table) => table.table_id === current && table.is_available) ? current : '')
      setAvailabilityChecked(true)
    } catch (availabilityError) {
      console.error('Could not check restaurant table availability.', availabilityError)
      setError(availabilityError.message || 'Could not check table availability.')
    } finally {
      setLoading(false)
    }
  }, [backend.configured, backend.ready, backend.tableManagementReady, backend.userId, date, time, guestCount])

  const loadReservations = useCallback(async () => {
    if (!backend.configured || !backend.ready || !backend.tableManagementReady || !backend.userId || backend.staffRole) return
    const result = await fetchCustomerReservations()
    setReservations(result)
  }, [backend.configured, backend.ready, backend.tableManagementReady, backend.userId, backend.staffRole])

  useEffect(() => {
    if (
      autoCheckStarted.current
      || !backend.configured
      || !backend.ready
      || !backend.tableManagementReady
      || !backend.userId
      || backend.staffRole
      || backend.customerActive === false
      || !backend.online
    ) return

    autoCheckStarted.current = true
    void loadAvailability()
  }, [backend.configured, backend.ready, backend.tableManagementReady, backend.userId, backend.staffRole, backend.customerActive, backend.online, loadAvailability])

  useEffect(() => {
    if (!backend.configured || !backend.ready || !backend.tableManagementReady || !backend.userId || backend.staffRole) return undefined
    let active = true
    const refresh = async () => {
      try {
        const result = await fetchCustomerReservations()
        if (active) setReservations(result)
      } catch (refreshError) {
        console.error('Could not load your restaurant reservations.', refreshError)
        if (active) setError(refreshError.message || 'Could not load your reservations.')
      }
    }
    const channel = supabase
      .channel(`customer-reservations-${backend.userId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'table_reservations',
        filter: `customer_id=eq.${backend.userId}`,
      }, () => {
        void refresh()
        if (availabilityChecked) void loadAvailability()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurant_tables' }, () => {
        if (availabilityChecked) void loadAvailability()
      })
      .subscribe()
    void refresh()
    return () => {
      active = false
      void supabase.removeChannel(channel)
    }
  }, [backend.configured, backend.ready, backend.tableManagementReady, backend.userId, backend.staffRole, availabilityChecked, loadAvailability])

  async function checkAvailability(event) {
    event.preventDefault()
    setAvailabilityChecked(true)
    if (!customerName.trim()) {
      setError('Enter your name to continue.')
      return
    }
    try {
      if (backend.configured) await actions.saveCustomerName(customerName.trim())
    } catch (profileError) {
      console.error('Could not save your customer profile before checking availability.', profileError)
      setError(profileError.message || 'Could not save your name. Please try again.')
      return
    }
    await loadAvailability()
  }

  async function bookTable(event) {
    event.preventDefault()
    const table = tableAvailability.find((item) => item.table_id === selectedTable && item.is_available)
    if (!table || !customerName.trim()) {
      setError('Select an available table and enter your name.')
      return
    }
    setBooking(true)
    setError('')
    try {
      await actions.saveCustomerName(customerName.trim())
      const startsAt = new Date(`${date}T${time}:00`).toISOString()
      const reservation = await createRemoteReservation({
        tableId: table.table_id,
        startsAt,
        guestCount: Number(guestCount),
        customerName: customerName.trim(),
        requestId: requestId.current,
      })
      if (reservation.status !== 'confirmed') {
        throw new Error(`This request is already ${reservation.status.replace('_', ' ')}. Check your reservation list for the latest status.`)
      }
      requestId.current = globalThis.crypto.randomUUID()
      setConfirmation({ ...reservation, table_number: table.table_number })
      setTableAvailability([])
      setSelectedTable('')
      setAvailabilityChecked(false)
      await loadReservations()
      notify('Your table has been successfully booked!', 'success')
    } catch (bookingError) {
      console.error('Could not create the restaurant reservation.', bookingError)
      const unavailable = /just been reserved|selected table is not available|already assigned|occupied/i.test(bookingError.message || '')
      if (unavailable) await loadAvailability()
      setError(unavailable
        ? 'Sorry, this table is not available. Please select another table.'
        : bookingError.message || 'Could not reserve that table. Check availability and try again.')
    } finally {
      setBooking(false)
    }
  }

  async function cancelReservation(reservationId) {
    setError('')
    try {
      await cancelRemoteReservation(reservationId)
      await loadReservations()
      if (availabilityChecked) await loadAvailability()
      notify('Your reservation has been cancelled.', 'info')
    } catch (cancelError) {
      console.error('Could not cancel the restaurant reservation.', cancelError)
      setError(cancelError.message || 'Could not cancel this reservation.')
    }
  }

  const tableName = (tableId) => tables.find((table) => table.databaseId === tableId)?.id || 'Restaurant table'

  useEffect(() => {
    setCustomerName((current) => current || customer.name || customerProfile?.full_name || '')
  }, [customer.name, customerProfile?.full_name])

  return (
    <div className="customer-page reservation-page">
      <PageHeader eyebrow="PLAN YOUR VISIT" title="Reserve a table" description="Choose your party size and arrival time to see live table availability." />
      {backend.configured && !backend.ready && <div className="backend-notice" role="status">{backend.error || 'Connecting to the restaurant reservation service…'}</div>}
      {backend.configured && backend.ready && !backend.tableManagementReady && <div className="backend-notice backend-notice-error" role="alert">Table reservations are not enabled in this Supabase project yet. Apply the table/reservation migration from the setup guide, then reload this page. {backend.tableManagementError}</div>}
      {backend.configured && !backend.online && <div className="backend-notice backend-notice-error" role="alert">You’re offline. Live availability and bookings are paused.</div>}
      {!backend.configured && <div className="backend-notice">Reservations require the configured Supabase backend. No demo booking will be created.</div>}
      {backend.staffRole && <div className="backend-notice">Staff accounts cannot create customer reservations. Sign out and continue with a guest or customer account.</div>}

      <section className="reservation-panel">
        <form className="reservation-form" onSubmit={checkAvailability}>
          <label className="field-label" htmlFor="reservation-name">Your name
            <input id="reservation-name" autoComplete="name" maxLength={120} required value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
          </label>
          <label className="field-label" htmlFor="reservation-date"><CalendarDays size={15} /> Date
            <input id="reservation-date" type="date" min={localDateInputValue()} required value={date} onChange={(event) => { setDate(event.target.value); setAvailabilityChecked(false); setTableAvailability([]) }} />
          </label>
          <label className="field-label" htmlFor="reservation-time"><Clock3 size={15} /> Arrival time
            <input id="reservation-time" type="time" required value={time} onChange={(event) => { setTime(event.target.value); setAvailabilityChecked(false); setTableAvailability([]) }} />
          </label>
          <label className="field-label" htmlFor="reservation-guests"><UsersRound size={15} /> Guests
            <select id="reservation-guests" value={guestCount} onChange={(event) => { setGuestCount(event.target.value); setAvailabilityChecked(false); setTableAvailability([]) }}>
              {Array.from({ length: 40 }, (_, index) => String(index + 1)).map((value) => <option key={value} value={value}>{value} {value === '1' ? 'guest' : 'guests'}</option>)}
            </select>
          </label>
          <button className="button button-primary" type="submit" disabled={!backend.configured || !backend.ready || !backend.tableManagementReady || !backend.online || loading || backend.staffRole || backend.customerActive === false}>
            {loading ? 'Checking…' : 'Check availability'} <ArrowRight size={16} />
          </button>
        </form>
        {availabilityChecked && (
          <form className="reservation-availability" onSubmit={bookTable}>
            <h2>Table availability</h2>
            {tableAvailability.length ? (
              <>
                <div className="customer-table-status-legend" aria-label="Table status legend">
                  <span><i className="legend-available" />Available</span>
                  <span><i className="legend-occupied" />Occupied</span>
                  <span><i className="legend-reserved" />Reserved</span>
                  <span><i className="legend-cleaning" />Cleaning</span>
                </div>
                <div className="customer-table-grid" role="group" aria-label="Restaurant tables">
                  {tableAvailability.map((table) => {
                    const statusLabel = {
                      available: 'Available',
                      occupied: 'Occupied',
                      reserved: 'Reserved',
                      cleaning: 'Cleaning',
                    }[table.status] || 'Unavailable'
                    return (
                      <button
                        className={`customer-table-option status-${table.status} ${selectedTable === table.table_id ? 'selected' : ''}`}
                        type="button"
                        key={table.table_id}
                        aria-pressed={selectedTable === table.table_id}
                        disabled={!table.is_available || booking}
                        onClick={() => setSelectedTable(table.table_id)}
                      >
                        <span className="customer-table-option-top">
                          <Table2 size={19} aria-hidden="true" />
                          <span className="customer-table-status">{statusLabel}</span>
                        </span>
                        <strong>{table.table_number}</strong>
                        <span className="customer-table-capacity">
                          {table.capacity} {Number(table.capacity) === 1 ? 'seat' : 'seats'}
                        </span>
                        {!table.is_available && table.status === 'available' && (
                          <span className="customer-table-capacity">Not enough seats for this party</span>
                        )}
                      </button>
                    )
                  })}
                </div>
                {!tableAvailability.some((table) => table.is_available) && (
                  <p>No tables are available for your party at this time. Try another time or party size.</p>
                )}
                <button className="button button-primary" type="submit" disabled={!selectedTable || booking || !backend.online || backend.customerActive === false}>
                  {booking ? 'Booking…' : 'Confirm reservation'} <ArrowRight size={16} />
                </button>
              </>
            ) : <p>No restaurant tables are currently listed. Please try again later or contact the restaurant.</p>}
          </form>
        )}
      </section>
      {error && <div className="backend-notice backend-notice-error" role="alert">{error}</div>}
      {confirmation && (
        <section className="reservation-confirmation" role="status">
          <CheckCircle2 size={22} />
          <div><strong>Your table has been successfully booked!</strong><p>{confirmation.table_number} · {Number(confirmation.guest_count)} guests · {formatDate(confirmation.starts_at)}</p></div>
        </section>
      )}
      <section className="reservation-list-section">
        <div className="section-heading-row"><div><span className="eyebrow">YOUR VISITS</span><h2>Your reservations</h2></div></div>
        {backend.configured && backend.ready && backend.tableManagementReady && !backend.staffRole && reservations.length ? (
          <div className="customer-order-list">
            {reservations.map((reservation) => (
              <article className="customer-order-row" key={reservation.id}>
                <div className="customer-order-info">
                  <span className="eyebrow">{tableName(reservation.table_id)} · {Number(reservation.guest_count)} guests</span>
                  <h2>{formatDate(reservation.starts_at)}</h2>
                  <p>{reservation.status === 'confirmed' ? 'Confirmed — please arrive around your reservation time.' : `Reservation ${reservation.status.replace('_', ' ')}.`}</p>
                </div>
                <div className="customer-order-total"><StatusBadge status={reservation.status.replace('_', ' ')} /></div>
                {reservation.status === 'confirmed' && new Date(reservation.starts_at) > new Date() && (
                  <button className="button button-secondary" type="button" onClick={() => void cancelReservation(reservation.id)}>Cancel reservation</button>
                )}
              </article>
            ))}
          </div>
        ) : backend.configured && backend.ready && backend.tableManagementReady && !backend.staffRole ? (
          <EmptyState icon={CalendarDays} title="No reservations yet" description="Your confirmed bookings and check-in status will appear here." />
        ) : null}
      </section>
    </div>
  )
}

export function OrderTrackingPage() {
  const { orders, customer, backend, actions } = useRestaurant()
  const notify = useToast()
  const [searchParams] = useSearchParams()
  const [chatOpen, setChatOpen] = useState(false)
  const [unreadMessages, setUnreadMessages] = useState(0)
  const requestedId = searchParams.get('orderId')
  const order = requestedId
    ? orders.find((item) => item.id === requestedId)
    : orders.find((item) => item.customerName === customer.name)
  const previousStatus = useRef(order?.status)

  useEffect(() => {
    if (!backend.userId || !order) return
    void actions.recordCustomerActivity('order_tracking_opened', { orderId: order.id }).catch((error) => {
      console.error(`Could not record tracking activity for ${order.id}.`, error)
    })
  }, [backend.userId, order?.id])

  useEffect(() => {
    if (!order) return
    if (previousStatus.current && previousStatus.current !== order.status) {
      const statusType = order.status === 'Cancelled' ? 'warning' : order.status === 'Ready' ? 'success' : 'info'
      notify(statusMessages[order.status], statusType)
    }
    previousStatus.current = order.status
  }, [order?.status, notify])

  useEffect(() => {
    if (!backend.configured || !backend.ready || !order || !supabase || backend.staffRole) {
      setUnreadMessages(0)
      return undefined
    }

    let active = true
    async function refreshUnread() {
      try {
        const messages = await fetchOrderMessages(order.id)
        if (active) {
          setUnreadMessages(messages.filter((message) =>
            message.sender_id !== backend.userId && !message.read_at,
          ).length)
        }
      } catch (error) {
        console.error('Could not refresh the order chat unread count.', error)
      }
    }
    const channel = supabase
      .channel(`customer-chat-unread-${order.id}-${backend.userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_messages', filter: `order_id=eq.${order.id}` }, () => {
        void refreshUnread()
      })
      .subscribe()
    void refreshUnread()

    return () => {
      active = false
      void supabase.removeChannel(channel)
    }
  }, [order?.id, backend.configured, backend.ready, backend.userId, backend.staffRole])

  if (backend.configured && backend.loading && !order) {
    return <div className="customer-page tracking-page"><div className="backend-notice" role="status">Looking up your private order…</div></div>
  }

  if (backend.error && !order) {
    return <div className="customer-page tracking-page"><div className="backend-notice backend-notice-error" role="alert">{backend.error}</div></div>
  }

  if (!order) {
    return (
      <div className="customer-page tracking-page">
        <EmptyState icon={Clock3} title={requestedId ? 'Order not found for this guest' : 'No active order yet'} description={requestedId ? 'This order may not belong to your secure customer session. Open an order from Your orders to continue.' : 'Once you place an order, we’ll keep you updated right here.'} action={<Link className="button button-primary" to="/orders">View your orders <ArrowRight size={17} /></Link>} />
      </div>
    )
  }

  const timeline = order.statusHistory || []
  const isCancelled = order.status === 'Cancelled'
  const visibleSteps = isCancelled
    ? [...orderSteps, { status: 'Cancelled', title: 'Order cancelled', description: 'The restaurant has cancelled this order.', icon: X }]
    : orderSteps

  return (
    <div className="customer-page tracking-page">
      <div className="tracking-success-banner">
        <span className={`success-check ${isCancelled ? 'is-cancelled' : ''}`}>{isCancelled ? <X size={19} /> : <Check size={19} />}</span>
        <div><strong>{isCancelled ? 'This order was cancelled' : `Order ${order.status.toLowerCase()}`}<small>{statusMessages[order.status]}</small></strong></div>
        <span className="order-number">{order.id}</span>
      </div>
      {order.status === 'Ready' && <div className="ready-alert"><ChefHat size={20} /><div><strong>Your food is ready!</strong><span>Our team is bringing it to {order.tableId} now.</span></div></div>}
      {backend.error && <div className="backend-notice backend-notice-error" role="alert">{backend.error} Showing the latest order information already received.</div>}
      {backend.configured && !backend.online && <div className="backend-notice backend-notice-error" role="status">You’re offline. This order may not show the latest status.</div>}
      {!backend.configured && <div className="backend-notice">Local demo mode: status changes are stored only in this browser. Shared updates and chat require Supabase setup.</div>}
      <div className="tracking-grid">
          <section className="tracking-card">
            <span className="eyebrow">ORDER PROGRESS</span>
            <h2>We’re on it, {order.customerName.split(' ')[0]}.</h2>
            <p className="tracking-summary">Order <strong>{order.id}</strong> · {order.tableId} · placed {formatDate(order.createdAt)}</p>
            <p className="tracking-status-message">{statusMessages[order.status]}</p>
            <div className="order-timeline">
              {visibleSteps.map((step) => {
                const history = timeline.find((item) => item.status === step.status)
                const completed = Boolean(history)
                const Icon = step.icon
                return (
                  <div className={`timeline-step ${completed ? 'complete' : ''} ${step.status === order.status ? 'current' : ''}`} key={step.status}>
                    <div className="timeline-icon"><Icon size={17} /></div>
                    <div className="timeline-content"><strong>{step.title}</strong><p>{step.description}</p></div>
                    <time>{history ? formatDate(history.at, { dateStyle: undefined, timeStyle: 'short' }) : step.status === 'Cancelled' ? 'Not cancelled' : isCancelled ? 'Not reached' : 'Up next'}</time>
                  </div>
                )
              })}
            </div>
          </section>
          <aside className="tracking-card tracking-order-card">
            <span className="eyebrow">ON YOUR TABLE</span>
            <h3>Order details</h3>
            <StatusBadge status={order.status} />
            {order.items.map((item) => <div className="tracking-item" key={item.id}><span>{item.quantity} × {item.name}</span><b>{formatCurrency(item.unitPrice * item.quantity)}</b></div>)}
            <div className="summary-line summary-total"><span>Total</span><b>{formatCurrency(order.total)}</b></div>
            <div className="tracking-customer-meta"><span>Guest</span><strong>{order.customerName}</strong><span>Table</span><strong>{order.tableId}</strong><span>Placed</span><strong>{formatDate(order.createdAt)}</strong></div>
            <button className="button button-secondary button-wide tracking-chat-button" type="button" onClick={() => setChatOpen(true)} disabled={!backend.configured}>
              <MessageCircle size={16} /> {backend.configured ? 'Message the restaurant' : 'Chat available after setup'}
              {unreadMessages > 0 && <span className="order-chat-unread">{unreadMessages} unread</span>}
            </button>
            <Link className="button button-secondary button-wide" to={`/bill/${order.id}`}>View your bill <ArrowRight size={16} /></Link>
          </aside>
      </div>
      {chatOpen && <OrderChat order={order} onClose={() => setChatOpen(false)} />}
    </div>
  )
}

export function BillPage() {
  const { orderId } = useParams()
  const [searchParams] = useSearchParams()
  const { orders, restaurantProfile } = useRestaurant()
  const order = orders.find((item) => item.id === orderId)

  useEffect(() => {
    if (searchParams.get('print') !== '1' || !order) return
    const printTimer = window.setTimeout(() => window.print(), 450)
    return () => window.clearTimeout(printTimer)
  }, [order, searchParams])

  if (!order) {
    return <div className="customer-page"><EmptyState icon={Search} title="We couldn’t find that bill" description="Check the order reference and try again." action={<Link to="/order-tracking" className="text-link"><ArrowLeft size={16} /> Back to order tracking</Link>} /></div>
  }

  return (
    <div className="customer-page bill-page">
      <div className="bill-toolbar"><Link to="/order-tracking" className="text-link"><ArrowLeft size={16} /> Back to your order</Link><button className="button button-secondary" type="button" onClick={() => window.print()}><Printer size={16} /> Print / Save as PDF</button></div>
      <article className="receipt">
        <div className="receipt-brand"><RestaurantLogo className="receipt-brand-mark" alt="" /><div><h1>{restaurantProfile.name}</h1><p>Thoughtful food, made with care.</p></div></div>
        <address className="receipt-address">{restaurantProfile.address}<span>{restaurantProfile.email} · {restaurantProfile.phone}</span></address>
        <div className="receipt-title-row">
          <div><span className="eyebrow">DINING DETAILS</span><h2>Guest receipt</h2></div>
          <div className="receipt-payment-status"><span>PAYMENT STATUS</span><StatusBadge status={order.paymentStatus} /></div>
        </div>
        <div className="receipt-info-grid">
          <div><span>INVOICE</span><strong>INV-{order.id.replace('ORD-', '')}</strong></div>
          <div><span>ORDER</span><strong>{order.id}</strong></div>
          <div><span>TABLE</span><strong>{order.tableId}</strong></div>
          <div><span>GUEST</span><strong>{order.customerName}</strong></div>
          <div><span>DATE &amp; TIME</span><strong>{formatDate(order.createdAt)}</strong></div>
        </div>
        <div className="receipt-items">
          <div className="receipt-table-head"><span>ITEM</span><span>QTY</span><span>UNIT PRICE</span><span>TOTAL</span></div>
          {order.items.map((item) => (
            <div className="receipt-item-row" key={item.id}>
              <div><strong>{item.name}</strong>{item.options?.extras?.length > 0 && <small>{item.options.extras.join(', ')}</small>}{item.options?.instructions && <small>Note: {item.options.instructions}</small>}</div>
              <span>{item.quantity}</span><span>{formatCurrency(item.unitPrice)}</span><strong>{formatCurrency(item.unitPrice * item.quantity)}</strong>
            </div>
          ))}
        </div>
        <div className="receipt-summary">
          <div><span>Subtotal</span><strong>{formatCurrency(order.subtotal)}</strong></div>
          <div><span>Tax</span><strong>{formatCurrency(order.tax)}</strong></div>
          {Number(order.discount) > 0 && <div><span>Discount</span><strong>−{formatCurrency(order.discount)}</strong></div>}
          <div><span>Service charge</span><strong>{formatCurrency(order.serviceCharge)}</strong></div>
          <div className="receipt-grand-total"><span>Total</span><strong>{formatCurrency(order.total)}</strong></div>
        </div>
        <div className="receipt-payment-method"><span>Payment method</span><strong>{order.paymentMethod || 'Handled with restaurant staff'}</strong></div>
        <div className="receipt-thanks"><span>Made with care, served with gratitude.</span><p>Thank you for choosing Table &amp; Thyme. We hope to see you again soon.</p></div>
        <div className="receipt-footer">This is a demo receipt. Payment is handled with restaurant staff.</div>
      </article>
    </div>
  )
}
