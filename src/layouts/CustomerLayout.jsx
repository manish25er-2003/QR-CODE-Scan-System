import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  CircleAlert,
  CircleUserRound,
  ClipboardList,
  CheckCircle2,
  Home,
  Info,
  Search,
  ShoppingBag,
  Table2,
  TriangleAlert,
  Utensils,
  X,
} from 'lucide-react'
import { useRestaurant } from '../context/RestaurantContext.jsx'
import { formatCurrency, Modal, RestaurantLogo } from '../components/common.jsx'
import { calculateOrderTotals } from '../utils/pricing.js'

const toastIcons = {
  success: CheckCircle2,
  warning: TriangleAlert,
  error: CircleAlert,
  info: Info,
}

function CustomerToastItem({ toast, onDismiss }) {
  const [closing, setClosing] = useState(false)
  const Icon = toastIcons[toast.type]

  useEffect(() => {
    if (toast.type === 'error') return undefined
    const timer = window.setTimeout(() => setClosing(true), toast.type === 'success' ? 3600 : 5200)
    return () => window.clearTimeout(timer)
  }, [toast.id, toast.type])

  return (
    <div
      className={`customer-toast customer-toast-${toast.type}${closing ? ' is-closing' : ''}`}
      role={toast.type === 'error' ? 'alert' : 'status'}
      aria-atomic="true"
      onAnimationEnd={() => {
        if (closing) onDismiss(toast.id)
      }}
    >
      <Icon size={19} aria-hidden="true" />
      <p>{toast.message}</p>
      <button type="button" aria-label="Dismiss notification" onClick={() => setClosing(true)}><X size={17} /></button>
    </div>
  )
}

function WelcomeGate({ tableId, invalidTable, restaurantName, onContinue }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  function submit(event) {
    event.preventDefault()
    if (invalidTable) {
      setError('This QR code does not match an active restaurant table.')
      return
    }
    if (name.trim().length < 2) {
      setError('Please enter a name with at least two characters.')
      return
    }
    onContinue(name.trim())
  }

  return (
    <div className="welcome-overlay">
      <form className="welcome-card" onSubmit={submit}>
        <div className="brand-mark brand-mark-large"><RestaurantLogo /></div>
        <span className="eyebrow">WELCOME TO</span>
        <h1>{restaurantName}</h1>
        <p className="welcome-copy">
          Settle in, take a look around, and let us bring something lovely to your table.
        </p>
        <div className="table-confirmation">
          <span className="table-dot" />
          {invalidTable ? 'Table could not be identified' : `You’re dining at ${tableId}`}
        </div>
        <label className="field-label" htmlFor="guest-name">What should we call you?</label>
        <input
          id="guest-name"
          autoComplete="name"
          placeholder="Your name"
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            setError('')
          }}
          disabled={invalidTable}
        />
        {error && <p className="form-error">{error}</p>}
        <button className="button button-primary button-wide" type="submit" disabled={invalidTable}>
          Continue to menu <ArrowRight size={17} />
        </button>
        <p className="privacy-note">Your name is only used to identify your order at this table.</p>
      </form>
    </div>
  )
}

function CustomerProfileSheet({
  customer,
  customerProfile,
  backend,
  actions,
  onClose,
  onSave,
  notify,
}) {
  const [name, setName] = useState(customer.name)
  const [email, setEmail] = useState(customerProfile?.email || '')
  const [phone, setPhone] = useState(customerProfile?.phone || '')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState(backend.customerAuthenticated ? 'account' : 'register')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (trimmedName.length < 2) {
      setError('Please enter a name with at least two characters.')
      return
    }
    if (backend.configured && (!email.trim() || !email.includes('@'))) {
      setError('Enter a valid email address.')
      return
    }
    if (backend.configured && !backend.customerAuthenticated && password.length < 8) {
      setError('Choose a password with at least 8 characters.')
      return
    }
    setSaving(true)
    setError('')
    try {
      if (backend.configured) {
        await actions.registerCustomer({
          fullName: trimmedName,
          email: email.trim(),
          phone: phone.trim(),
          password,
        })
        notify(customerProfile ? 'Your customer profile was updated.' : 'Your customer account was registered.', 'success')
      } else {
        onSave(trimmedName)
        return
      }
      onClose()
    } catch (saveError) {
      console.error('Could not save the customer account.', saveError)
      setError(saveError.message || 'Could not save your details. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  async function signIn(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const profile = await actions.signInCustomer(email.trim(), password)
      if (!profile) {
        setMode('register')
        setError('Finish your customer profile to continue.')
        return
      }
      notify('You’re signed in to your customer account.', 'success')
      onClose()
    } catch (signInError) {
      console.error('Could not sign in to the customer account.', signInError)
      setError(signInError.message || 'Could not sign in. Check your email and password.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Your dining profile" description={backend.configured ? 'Register or sign in to keep your order history connected to you.' : 'Your guest name stays in this browser and appears with your orders.'} onClose={onClose} className="profile-sheet">
      {backend.configured && !backend.customerAuthenticated && (
        <div className="customer-account-tabs">
          <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError('') }}>Create account</button>
          <button type="button" className={mode === 'sign-in' ? 'active' : ''} onClick={() => { setMode('sign-in'); setError('') }}>Sign in</button>
        </div>
      )}
      {backend.configured && !backend.ready && <p className={backend.error ? 'backend-notice backend-notice-error' : 'backend-notice'} role={backend.error ? 'alert' : 'status'}>{backend.error || 'Connecting securely to your customer account…'}</p>}
      {backend.customerActive === false && <p className="backend-notice backend-notice-error" role="alert">This account is inactive. Contact the restaurant for assistance. You can still sign out.</p>}
      <form className="customer-profile-form" onSubmit={mode === 'sign-in' ? signIn : submit}>
        <div className="profile-table-card">
          <span><Table2 size={18} /></span>
          <div><small>YOU’RE DINING AT</small><strong>{customer.tableId}</strong></div>
        </div>
        {mode !== 'sign-in' && <label className="field-label" htmlFor="customer-profile-name">Full name
          <input id="customer-profile-name" autoComplete="name" maxLength={120} value={name} onChange={(event) => { setName(event.target.value); setError('') }} />
        </label>}
        {backend.configured && <>
          <label className="field-label" htmlFor="customer-profile-email">Email address
            <input id="customer-profile-email" type="email" autoComplete="email" required value={email} onChange={(event) => { setEmail(event.target.value); setError('') }} />
          </label>
          {mode !== 'sign-in' && <label className="field-label" htmlFor="customer-profile-phone">Phone number <span className="field-optional">(optional)</span>
            <input id="customer-profile-phone" type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
          </label>}
          {(!backend.customerAuthenticated || mode === 'sign-in') && <label className="field-label" htmlFor="customer-profile-password">Password
            <input id="customer-profile-password" type="password" autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} minLength={8} required value={password} onChange={(event) => { setPassword(event.target.value); setError('') }} />
          </label>}
          {mode === 'register' && !backend.customerAuthenticated && <p className="customer-account-note">Your current guest session, orders, and table are retained when this account is created. If email confirmation is enabled, verify your address before signing in elsewhere.</p>}
        </>}
        {error && <p className="form-error">{error}</p>}
        <button className="button button-primary button-wide" type="submit" disabled={saving || (backend.configured && !backend.ready) || backend.customerActive === false}>{saving ? 'Saving…' : mode === 'sign-in' ? 'Sign in' : backend.customerAuthenticated ? 'Save profile' : backend.configured ? 'Create customer account' : 'Save guest details'} <ArrowRight size={16} /></button>
        {backend.customerAuthenticated && <button className="button button-secondary button-wide" type="button" disabled={saving} onClick={async () => {
          setSaving(true)
          try {
            await actions.signOutCustomer()
            notify('You have signed out. You can continue as a guest.', 'info')
            onClose()
          } catch (signOutError) {
            setError(signOutError.message || 'Could not sign out.')
          } finally {
            setSaving(false)
          }
        }}>Sign out</button>}
      </form>
    </Modal>
  )
}

export default function CustomerLayout() {
  const { customer, customerProfile, backend, tables, cart, restaurantProfile, actions } = useRestaurant()
  const location = useLocation()
  const navigate = useNavigate()
  const [toasts, setToasts] = useState([])
  const toastSequence = useRef(0)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [searchValue, setSearchValue] = useState('')
  const [profileOpen, setProfileOpen] = useState(false)
  const requestedTable = new URLSearchParams(location.search).get('table')
  const isValidTable = !requestedTable || tables.some((table) => table.id === requestedTable)
  const isBillRoute = location.pathname.startsWith('/bill/')
  const tableId = requestedTable && isValidTable ? requestedTable : customer.tableId
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0)
  const cartTotal = calculateOrderTotals(
    cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
  ).total
  const showCartSummary = cartCount > 0 && (location.pathname === '/' || location.pathname === '/menu')
  const showCheckoutBar = cartCount > 0 && location.pathname === '/cart'

  const notify = useCallback((message, type = 'info') => {
    const id = ++toastSequence.current
    setToasts((current) => [...current.slice(-2), { id, message, type }])
  }, [])
  const dismissToast = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  useEffect(() => {
    if (!requestedTable || !isValidTable || requestedTable === customer.tableId) return
    actions.setCustomer({ ...customer, name: '', tableId: requestedTable })
  }, [requestedTable, isValidTable, customer, actions])

  function search(event) {
    event.preventDefault()
    navigate(`/menu${searchValue ? `?search=${encodeURIComponent(searchValue)}` : ''}`)
    setMobileSearchOpen(false)
  }

  function continueToMenu(name) {
    actions.setCustomer({ name, tableId: tableId || 'TABLE-01' })
  }

  return (
    <div className={`customer-shell ${showCartSummary ? 'has-cart-summary' : ''}`}>
      <header className="customer-header">
        <Link className="customer-brand" to="/">
          <span className="brand-mark"><RestaurantLogo /></span>
          <span className="brand-copy"><strong>{restaurantProfile.name}</strong><small>Kitchen &amp; dining</small></span>
        </Link>
        <div className="customer-header-center">
          <NavLink to="/" end>Discover</NavLink>
          <NavLink to="/menu">Our menu</NavLink>
          <NavLink to="/orders">Orders</NavLink>
        </div>
        <div className="customer-header-actions">
          <span className="table-chip"><span className="table-dot" />{tableId}</span>
          <button className="icon-button customer-search-trigger" type="button" aria-label="Search menu" onClick={() => setMobileSearchOpen(!mobileSearchOpen)}>
            {mobileSearchOpen ? <X size={19} /> : <Search size={19} />}
          </button>
          <button className="guest-button" type="button" onClick={() => setProfileOpen(true)} aria-label="Edit your profile">
            <CircleUserRound size={18} /><span>{customer.name || 'Guest'}</span>
          </button>
          <Link className="cart-button" to="/cart" aria-label={`Cart with ${cartCount} items`}>
            <ShoppingBag size={19} /><span>Bag</span><b>{cartCount}</b>
          </Link>
        </div>
        {mobileSearchOpen && (
          <form className="mobile-search-form" onSubmit={search}>
            <input autoFocus aria-label="Search menu" placeholder="Search dishes..." value={searchValue} onChange={(event) => setSearchValue(event.target.value)} />
            <button type="submit" className="button button-primary">Search</button>
          </form>
        )}
      </header>
      <main className="customer-main">
        <Outlet context={{ notify }} />
      </main>
      <footer className="customer-footer">
        <Link className="customer-brand" to="/">
          <span className="brand-mark"><RestaurantLogo /></span>
          <strong>{restaurantProfile.name}</strong>
        </Link>
        <span>Thoughtful food, made with care. · Open daily {restaurantProfile.openingHours}</span>
        <Link to="/admin/login" className="staff-link">Staff sign in</Link>
      </footer>
      {showCartSummary && (
        <Link className="mobile-cart-bar" to="/cart" aria-label={`View cart, ${cartCount} items, ${formatCurrency(cartTotal)}`}>
          <span><ShoppingBag size={18} /><span>View your bag</span><b>{cartCount}</b></span>
          <strong>{formatCurrency(cartTotal)} <ArrowRight size={17} /></strong>
        </Link>
      )}
      <nav className="customer-bottom-nav" aria-label="Guest navigation">
        <NavLink to="/" end><Home size={19} /><span>Home</span></NavLink>
        <NavLink to="/menu"><Utensils size={19} /><span>Menu</span></NavLink>
        <NavLink to="/orders"><ClipboardList size={19} /><span>Orders</span></NavLink>
        <NavLink to="/cart" aria-label={`Cart, ${cartCount} items`}><ShoppingBag size={19} /><span>Cart</span>{cartCount > 0 && <b>{cartCount}</b>}</NavLink>
        <button type="button" onClick={() => setProfileOpen(true)} aria-label="Open profile"><CircleUserRound size={19} /><span>Profile</span></button>
      </nav>
      {toasts.length > 0 && (
        <div className={`customer-toast-stack${showCartSummary || showCheckoutBar ? ' has-floating-action' : ''}`} aria-label="Notifications">
          {toasts.map((toast) => <CustomerToastItem key={toast.id} toast={toast} onDismiss={dismissToast} />)}
        </div>
      )}
      {profileOpen && customer.name && (
        <CustomerProfileSheet
          customer={customer}
          customerProfile={customerProfile}
          backend={backend}
          actions={actions}
          onClose={() => setProfileOpen(false)}
          notify={notify}
          onSave={(name) => {
            actions.setCustomer({ ...customer, name })
            setProfileOpen(false)
            notify('Your dining profile has been updated.', 'success')
          }}
        />
      )}
      {(!customer.name || !isValidTable) && !isBillRoute && (
        <WelcomeGate
          tableId={tableId || 'TABLE-01'}
          invalidTable={!isValidTable}
          restaurantName={restaurantProfile.name}
          onContinue={continueToMenu}
        />
      )}
    </div>
  )
}
