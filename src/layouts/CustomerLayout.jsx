import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  CircleUserRound,
  ClipboardList,
  Keyboard,
  Home,
  LayoutDashboard,
  Menu as MenuIcon,
  QrCode,
  Search,
  ShoppingBag,
  Table2,
  Utensils,
  X,
} from 'lucide-react'
import { useRestaurant } from '../context/RestaurantContext.jsx'
import { formatCurrency, Modal, RestaurantLogo, useToast } from '../components/common.jsx'
import {
  findActiveTable,
  findTableRecord,
  isTableActive,
  parseTableQrValue,
} from '../utils/tableIdentification.js'
import { calculateOrderTotals } from '../utils/pricing.js'

function StaffContact({ phone }) {
  const phoneText = typeof phone === 'string' ? phone : ''
  const phoneLink = phoneText.replace(/[^\d+]/g, '')

  return (
    <p className="welcome-contact">
      Need help? {phoneLink
        ? <a href={`tel:${phoneLink}`}>Call restaurant staff at {phoneText}</a>
        : 'Please ask a restaurant team member.'}
    </p>
  )
}

function getTableUnavailableMessage(tables, tableId) {
  const table = findTableRecord(tables, tableId)
  if (table && !isTableActive(table)) {
    return `${table.id} is currently unavailable. Please contact restaurant staff.`
  }
  return tableId
    ? `We couldn't find ${tableId} in the restaurant's active tables. Check the number or ask staff for help.`
    : 'This code does not contain a table number. Scan the QR code on your table or enter its printed number.'
}

function WelcomeGate({
  qrTableId,
  initialName,
  initialTableError,
  tables,
  restaurantName,
  restaurantPhone,
  supabaseConfigured,
  hasCustomerProfile,
  onContinue,
  onCheckAvailability,
  onSaveName,
  onNavigate,
  onEditName,
}) {
  const [step, setStep] = useState(hasCustomerProfile || Boolean(initialName) ? 'returning' : 'name')
  const [name, setName] = useState(initialName)
  const [manualTableId, setManualTableId] = useState('')
  const [identifiedTable, setIdentifiedTable] = useState(null)
  const [error, setError] = useState('')
  const [tableError, setTableError] = useState(initialTableError)
  const [scanMessage, setScanMessage] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [nameSaved, setNameSaved] = useState(hasCustomerProfile || Boolean(initialName))
  const [orderingFromWelcome, setOrderingFromWelcome] = useState(false)
  const videoRef = useRef(null)

  useEffect(() => {
    if (step !== 'scan') return undefined

    let cancelled = false
    let scanner

    async function startScanner() {
      try {
        const { default: QrScanner } = await import('qr-scanner')
        if (cancelled || !videoRef.current) return

        scanner = new QrScanner(
          videoRef.current,
          (result) => {
            if (cancelled) return
            const scannedTableId = parseTableQrValue(result.data)
            const table = findActiveTable(tables, scannedTableId)

            if (!table) {
              setScanMessage(getTableUnavailableMessage(tables, scannedTableId))
              return
            }

            setIdentifiedTable(table)
            setTableError('')
            setStep('confirmation')
          },
          {
            preferredCamera: 'environment',
            returnDetailedScanResult: true,
            highlightScanRegion: true,
            highlightCodeOutline: true,
            maxScansPerSecond: 8,
          },
        )
        await scanner.start()
      } catch (cameraError) {
        if (!cancelled) {
          console.error('Could not start the table QR camera.', cameraError)
          setScanMessage('Camera access is unavailable. Allow camera access or enter your table number instead.')
        }
      }
    }

    void startScanner()
    return () => {
      cancelled = true
      scanner?.stop()
      scanner?.destroy()
    }
  }, [step, tables])

  async function submitName(event) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (trimmedName.length < 2) {
      setError('Please enter a name with at least two characters.')
      return
    }

    if (qrTableId) {
      const table = findActiveTable(tables, qrTableId)
      if (!table) {
        setTableError(getTableUnavailableMessage(tables, qrTableId))
        setStep('table')
        return
      }
    }
    setSavingName(true)
    setError('')
    try {
      await onSaveName(trimmedName)
      setName(trimmedName)
      setNameSaved(true)
      if (qrTableId) {
        await onContinue(trimmedName, qrTableId)
        return
      }
      setStep('returning')
    } catch (saveError) {
      console.error('Could not save the customer name to the secure profile.', saveError)
      setError(saveError.message || 'Could not save your name. Please try again.')
    } finally {
      setSavingName(false)
    }
  }

  function verifyManualTable(event) {
    event.preventDefault()

    const table = findActiveTable(tables, manualTableId)
    if (!table) {
      setTableError(getTableUnavailableMessage(tables, manualTableId.trim().toUpperCase()))
      return
    }

    setIdentifiedTable(table)
    setTableError('')
    setStep('confirmation')
  }

  async function confirmTable() {
    const table = findActiveTable(tables, identifiedTable?.id)
    if (!table) {
      setTableError(getTableUnavailableMessage(tables, identifiedTable?.id))
      setStep('table')
      return
    }
    try {
      await onContinue(name, table.id, orderingFromWelcome)
    } catch (confirmError) {
      setTableError(confirmError.message || 'Could not start this table session.')
      setStep('table')
    }
  }

  return (
    <div className="welcome-overlay">
      <section
        className={`welcome-card welcome-card-${step}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
      >
        <RestaurantLogo className="brand-mark-large" />
        <span className="eyebrow">{step === 'name' ? 'WELCOME TO' : step === 'returning' ? 'TABLE & THYME' : step === 'confirmation' ? 'TABLE IDENTIFIED' : 'TABLE & THYME'}</span>
        <h1 id="welcome-title">
          {step === 'name' ? restaurantName : step === 'returning' ? `Welcome back, ${name}` : step === 'table' ? 'Find Your Table' : step === 'scan' ? 'Scan Table QR Code' : 'Table confirmed'}
        </h1>
        <Link className="admin-access-link welcome-admin-access" to="/admin/login" aria-label="Admin Access">
          <LayoutDashboard size={16} /><span>Admin Access</span>
        </Link>

        {step === 'name' && (
          <form onSubmit={submitName}>
            <p className="welcome-copy">Settle in, take a look around, and let us bring something lovely to your table.</p>
            {qrTableId && (
              <div className="table-confirmation">
                <span className="table-dot" />
                You’re dining at {qrTableId}
              </div>
            )}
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
            />
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-primary button-wide" type="submit" disabled={savingName}>
              {savingName ? 'Saving your name…' : qrTableId ? 'Continue to menu' : 'Continue'} <ArrowRight size={17} />
            </button>
            <p className="privacy-note">
              {supabaseConfigured
                ? 'Your name is saved to your secure customer profile.'
                : 'In this local demo, your name is stored on this device only.'}
            </p>
          </form>
        )}

        {step === 'returning' && (
          <div className="returning-welcome-step">
            <p className="welcome-copy">Good to see you again, {name || 'there'}. What would you like to do?</p>
            <div className="returning-welcome-actions">
              <button type="button" onClick={() => onCheckAvailability(name)}>
                <Table2 size={18} /><span>Check Table Availability</span><ArrowRight size={16} />
              </button>
              <button type="button" onClick={() => onNavigate('/reservations')}>
                <CalendarDays size={18} /><span>Book a Table</span><ArrowRight size={16} />
              </button>
              <button type="button" onClick={() => {
                setOrderingFromWelcome(true)
                setStep('table')
              }}>
                <Utensils size={18} /><span>Order Food</span><ArrowRight size={16} />
              </button>
              <button type="button" onClick={() => onNavigate('/orders')}>
                <ClipboardList size={18} /><span>View My Orders</span><ArrowRight size={16} />
              </button>
              <button type="button" onClick={() => onNavigate('/reservations')}>
                <CalendarDays size={18} /><span>View My Reservations</span><ArrowRight size={16} />
              </button>
              <button type="button" onClick={onEditName}>
                <CircleUserRound size={18} /><span>Update My Name</span><ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {step === 'table' && (
          <div className="welcome-table-step">
            <p className="welcome-copy">Hi {name}, check live availability or find your table using its QR code.</p>
            {tableError && <p className="table-identification-error" role="alert">{tableError}</p>}
            <button
              className="button button-primary button-wide"
              type="button"
              onClick={() => onCheckAvailability(name)}
            >
              <Table2 size={17} /> Check Table Availability
            </button>
            <article className="table-identification-option">
              <span className="table-identification-icon"><QrCode size={22} /></span>
              <div>
                <h2>Scan Table QR Code</h2>
                <p>Point your camera at the code placed on your table.</p>
              </div>
              <button
                className="button button-primary button-wide"
                type="button"
                onClick={() => {
                  setScanMessage('')
                  setStep('scan')
                }}
              >
                Scan QR Code <ArrowRight size={16} />
              </button>
            </article>
            <form className="manual-table-form" onSubmit={verifyManualTable}>
              <span className="table-identification-icon"><Keyboard size={21} /></span>
              <div className="manual-table-content">
                <h2>Enter Table Number</h2>
                <label className="field-label" htmlFor="manual-table-number">Use the ID printed on your table</label>
                <datalist id="active-table-numbers">
                  {tables.filter(isTableActive).map((table) => <option key={table.id} value={table.id} />)}
                </datalist>
                <div className="manual-table-controls">
                  <input
                    id="manual-table-number"
                    aria-label="Table number"
                    autoCapitalize="characters"
                    autoComplete="off"
                    list="active-table-numbers"
                    maxLength={32}
                    placeholder="TABLE-01"
                    value={manualTableId}
                    onChange={(event) => {
                      setManualTableId(event.target.value)
                      setTableError('')
                    }}
                  />
                  <button className="button button-secondary" type="submit">Verify table</button>
                </div>
              </div>
            </form>
            <StaffContact phone={restaurantPhone} />
            <button className="welcome-back-button" type="button" onClick={() => setStep(nameSaved ? 'returning' : 'name')}>
              <ArrowLeft size={15} /> {nameSaved ? 'Back to welcome' : 'Back to your name'}
            </button>
          </div>
        )}

        {step === 'scan' && (
          <div className="welcome-scanner-step">
            <p className="welcome-copy">Allow camera access, then hold the table QR code inside the frame.</p>
            <div className="table-scanner-frame">
              <video ref={videoRef} muted playsInline aria-label="Camera preview for scanning a table QR code" />
            </div>
            <p className="scanner-guidance" role={scanMessage ? 'alert' : 'status'}>
              {scanMessage || 'Keep the code steady and well lit.'}
            </p>
            {scanMessage && <StaffContact phone={restaurantPhone} />}
            <button className="button button-secondary button-wide" type="button" onClick={() => setStep('table')}>
              <Keyboard size={16} /> Enter table number instead
            </button>
          </div>
        )}

        {step === 'confirmation' && identifiedTable && (
          <div className="welcome-confirmation-step">
            <CheckCircle2 className="table-confirmation-check" size={38} aria-hidden="true" />
            <p className="welcome-copy">You’re all set, {name}. Your table has been verified.</p>
            <div className="identified-table-summary">
              <span>YOUR TABLE</span>
              <strong>{identifiedTable.id}</strong>
            </div>
            <p className="table-confirmation-message">Welcome, {name}. We’ll bring your order to {identifiedTable.id}.</p>
            <button className="button button-primary button-wide" type="button" onClick={confirmTable}>
              Explore Menu <ArrowRight size={17} />
            </button>
            {tableError && <>
              <p className="table-identification-error" role="alert">{tableError}</p>
              <StaffContact phone={restaurantPhone} />
            </>}
            <button className="welcome-back-button" type="button" onClick={() => setStep('table')}>
              <ArrowLeft size={15} /> Change table
            </button>
          </div>
        )}
      </section>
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
  const [warning, setWarning] = useState(false)

  async function saveGuestName() {
    const trimmedName = name.trim()
    if (trimmedName.length < 2) {
      setWarning(true)
      setError('Please enter a name with at least two characters.')
      return
    }
    setSaving(true)
    setWarning(false)
    setError('')
    try {
      await actions.saveCustomerName(trimmedName)
      notify('Your name has been updated.', 'success')
      onClose()
    } catch (saveError) {
      console.error('Could not update the guest customer name.', saveError)
      setError(saveError.message || 'Could not update your name.')
    } finally {
      setSaving(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (trimmedName.length < 2) {
      setWarning(true)
      const message = 'Please enter a name with at least two characters.'
      setError(message)
      notify(message, 'warning')
      return
    }
    if (backend.configured && (!email.trim() || !email.includes('@'))) {
      setWarning(true)
      const message = 'Enter a valid email address.'
      setError(message)
      notify(message, 'warning')
      return
    }
    if (backend.configured && !backend.customerAuthenticated && password.length < 8) {
      setWarning(true)
      const message = 'Choose a password with at least 8 characters.'
      setError(message)
      notify(message, 'warning')
      return
    }
    setSaving(true)
    setWarning(false)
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
      const message = saveError.message || 'Could not save your details. Please try again.'
      setWarning(false)
      setError(message)
      notify(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  async function signIn(event) {
    event.preventDefault()
    setSaving(true)
    setWarning(false)
    setError('')
    try {
      const profile = await actions.signInCustomer(email.trim(), password)
      if (!profile) {
        setMode('register')
        setWarning(true)
        const message = 'Finish your customer profile to continue.'
        setError(message)
        notify(message, 'warning')
        return
      }
      notify('You’re signed in to your customer account.', 'success')
      onClose()
    } catch (signInError) {
      console.error('Could not sign in to the customer account.', signInError)
      const message = signInError.message || 'Could not sign in. Check your email and password.'
      setWarning(false)
      setError(message)
      notify(message, 'error')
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
        {backend.configured && customerProfile?.is_guest && mode !== 'sign-in' && (
          <button className="button button-secondary button-wide" type="button" disabled={saving} onClick={() => void saveGuestName()}>
            {saving ? 'Saving…' : 'Save name only'} <CheckCircle2 size={16} />
          </button>
        )}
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
        {error && <p className={warning ? 'form-warning' : 'form-error'} role={warning ? 'status' : 'alert'}>{error}</p>}
        <button className="button button-primary button-wide" type="submit" disabled={saving || (backend.configured && !backend.ready) || backend.customerActive === false}>{saving ? 'Saving…' : mode === 'sign-in' ? 'Sign in' : backend.customerAuthenticated ? 'Save profile' : backend.configured ? 'Create customer account' : 'Save guest details'} <ArrowRight size={16} /></button>
        {backend.customerAuthenticated && <button className="button button-secondary button-wide" type="button" disabled={saving} onClick={async () => {
          setSaving(true)
          try {
            await actions.signOutCustomer()
            notify('You have signed out. You can continue as a guest.', 'info')
            onClose()
          } catch (signOutError) {
            const message = signOutError.message || 'Could not sign out.'
            setWarning(false)
            setError(message)
            notify(message, 'error')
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
  const notify = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [searchValue, setSearchValue] = useState('')
  const [profileOpen, setProfileOpen] = useState(false)
  const processedTableRouteRef = useRef('')
  const requestedTable = new URLSearchParams(location.search).get('table')?.trim() || ''
  const requestedTableRecord = findTableRecord(tables, requestedTable)
  const requestedActiveTable = findActiveTable(tables, requestedTable)
  const tableRouteKey = `${location.pathname}${location.search}:${requestedActiveTable?.id || 'invalid'}`
  const customerTable = findActiveTable(tables, customer.tableId)
  const isBillRoute = location.pathname.startsWith('/bill/')
  const isReservationRoute = location.pathname === '/reservations'
  const tableId = requestedTable
    ? requestedActiveTable?.id || ''
    : customer.tableVerified
      ? customerTable?.id || ''
      : ''
  const hasVerifiedCustomer = Boolean(
    typeof customer.name === 'string'
    && customer.name.trim()
    && customer.tableVerified
    && customerTable
    && (!requestedTable || requestedActiveTable?.id === customerTable.id),
  )
  const hasCustomerProfile = backend.configured
    ? Boolean(customerProfile?.full_name)
    : Boolean(customer.name)
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0)
  const cartTotal = calculateOrderTotals(
    cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
  ).total
  const showCartSummary = cartCount > 0 && (location.pathname === '/' || location.pathname === '/menu')
  const tableIssue = requestedTable && !requestedActiveTable
    ? getTableUnavailableMessage(tables, requestedTableRecord?.id || requestedTable)
    : ''
  const initialName = backend.configured
    ? customerProfile?.full_name || ''
    : requestedTable && requestedActiveTable?.id !== customer.tableId
      ? ''
      : typeof customer.name === 'string' ? customer.name : ''
  const showWelcomeGate = !hasVerifiedCustomer
    && !isBillRoute
    && !isReservationRoute
    && !backend.staffRole
    && (!backend.configured || backend.ready)
    && (!hasCustomerProfile || ['/', '/menu', '/cart'].includes(location.pathname))

  useEffect(() => {
    function handleTableSessionEnded() {
      notify('Your visit has been checked out. Thank you for dining with us.', 'info')
      navigate('/', { replace: true })
    }
    window.addEventListener('restaurant-table-session-ended', handleTableSessionEnded)
    return () => window.removeEventListener('restaurant-table-session-ended', handleTableSessionEnded)
  }, [navigate, notify])

  useEffect(() => {
    if (!requestedTable) {
      processedTableRouteRef.current = ''
      return
    }

    if (processedTableRouteRef.current === tableRouteKey) return
    processedTableRouteRef.current = tableRouteKey

    if (!requestedActiveTable) {
      if (customer.tableVerified) actions.setCustomer({ ...customer, tableVerified: false })
      return
    }

    if (customer.tableVerified && customer.tableId === requestedActiveTable.id) return
    if (backend.configured) {
      const name = customerProfile?.full_name || customer.name
      if (!name) return
      void actions.startTableSession({
        tableNumber: requestedActiveTable.id,
        customerName: name,
      }).catch((error) => {
        notify(error.message || 'Could not start this table session.', 'error')
      })
      return
    }
    actions.setCustomer({
      name: customer.name,
      tableId: requestedActiveTable.id,
      tableVerified: true,
    })
  }, [requestedTable, requestedActiveTable, tableRouteKey, customer, customerProfile, backend.configured, actions, notify])

  function search(event) {
    event.preventDefault()
    navigate(`/menu${searchValue ? `?search=${encodeURIComponent(searchValue)}` : ''}`)
    setMobileSearchOpen(false)
  }

  async function continueToMenu(name, verifiedTableId, goToMenu = false) {
    const table = findActiveTable(tables, verifiedTableId)
    if (!table) return

    if (backend.configured) {
      await actions.saveCustomerName(name)
      await actions.startTableSession({
        tableNumber: table.id,
        customerName: name,
      })
    } else {
      actions.setCustomer({ name, tableId: table.id, tableVerified: true })
    }
    if (goToMenu) navigate('/menu')
    if (requestedTable && !requestedActiveTable) {
      const searchParams = new URLSearchParams(location.search)
      searchParams.delete('table')
      const search = searchParams.toString()
      navigate({
        pathname: location.pathname,
        search: search ? `?${search}` : '',
        hash: location.hash,
      }, { replace: true })
    }
  }

  async function checkTableAvailability(name) {
    try {
      if (!hasCustomerProfile) await actions.saveCustomerName(name)
      navigate('/reservations')
    } catch (error) {
      console.error('Could not save the customer name before checking table availability.', error)
      notify(error.message || 'Could not save your name. Please try again.', 'error')
    }
  }

  async function saveCustomerName(name) {
    await actions.saveCustomerName(name)
  }

  return (
    <div className={`customer-shell ${showCartSummary ? 'has-cart-summary' : ''}`}>
      <header className={`customer-header ${mobileMenuOpen ? 'has-open-mobile-menu' : ''}`}>
        <Link className="customer-brand" to="/">
          <RestaurantLogo />
          <span className="brand-copy"><strong>{restaurantProfile.name}</strong><small>Kitchen &amp; dining</small></span>
        </Link>
        <div className="customer-header-center">
          <NavLink to="/" end>Discover</NavLink>
          <NavLink to="/menu">Our menu</NavLink>
          <NavLink to="/orders">Orders</NavLink>
          <NavLink to="/reservations">Reservations</NavLink>
        </div>
        <div className="customer-header-actions">
          <span className="table-chip" aria-label={tableId ? `Current table ${tableId}` : 'Find your table'} title={tableId || 'Find your table'}>
            <span className="table-dot" /><span className="table-chip-label">{tableId || 'Find your table'}</span>
          </span>
          <button className="icon-button customer-search-trigger" type="button" aria-label="Search menu" onClick={() => {
            setMobileMenuOpen(false)
            setMobileSearchOpen(!mobileSearchOpen)
          }}>
            {mobileSearchOpen ? <X size={19} /> : <Search size={19} />}
          </button>
          <Link className="admin-access-link" to="/admin/login" aria-label="Admin Access" title="Admin Access">
            <LayoutDashboard size={16} /><span>Admin Access</span>
          </Link>
          <button className="guest-button" type="button" onClick={() => setProfileOpen(true)} aria-label="Edit your profile">
            <CircleUserRound size={18} /><span>{customer.name || 'Guest'}</span>
          </button>
          <Link className="cart-button" to="/cart" aria-label={`Cart with ${cartCount} items`}>
            <ShoppingBag size={19} /><span>Bag</span><b>{cartCount}</b>
          </Link>
        </div>
        <button
          className="mobile-menu-button"
          type="button"
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
          aria-controls="customer-mobile-menu"
          onClick={() => {
            setMobileSearchOpen(false)
            setMobileMenuOpen((current) => !current)
          }}
        >
          {mobileMenuOpen ? <X size={20} /> : <MenuIcon size={20} />}
        </button>
        {mobileMenuOpen && (
          <nav className="customer-mobile-menu" id="customer-mobile-menu" aria-label="Customer navigation">
            <div className="customer-mobile-menu-heading">
              <strong>{customer.name ? `Welcome, ${customer.name}` : 'Guest dining'}</strong>
              <button type="button" aria-label="Close navigation menu" onClick={() => setMobileMenuOpen(false)}><X size={18} /></button>
            </div>
            <Link to="/" onClick={() => setMobileMenuOpen(false)}><Home size={17} />Discover</Link>
            <Link to="/menu" onClick={() => setMobileMenuOpen(false)}><Utensils size={17} />Our menu</Link>
            <Link to="/orders" onClick={() => setMobileMenuOpen(false)}><ClipboardList size={17} />My orders</Link>
            <Link to="/reservations" onClick={() => setMobileMenuOpen(false)}><CalendarDays size={17} />My reservations</Link>
            <button type="button" disabled={!customer.name} onClick={() => {
              setMobileMenuOpen(false)
              setProfileOpen(true)
            }}><CircleUserRound size={17} />Edit profile</button>
            <Link className="customer-mobile-admin-link" to="/admin/login" onClick={() => setMobileMenuOpen(false)}>
              <LayoutDashboard size={17} />Admin Access
            </Link>
          </nav>
        )}
        {mobileSearchOpen && (
          <form className="mobile-search-form" onSubmit={search}>
            <input autoFocus aria-label="Search menu" placeholder="Search dishes..." value={searchValue} onChange={(event) => setSearchValue(event.target.value)} />
            <button type="submit" className="button button-primary">Search</button>
          </form>
        )}
      </header>
      {mobileMenuOpen && <button className="customer-menu-scrim" type="button" aria-label="Close navigation menu" onClick={() => setMobileMenuOpen(false)} />}
      <main className="customer-main">
        <Outlet />
      </main>
      <footer className="customer-footer">
        <Link className="customer-brand" to="/">
          <RestaurantLogo />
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
        <NavLink to="/reservations"><Table2 size={19} /><span>Book</span></NavLink>
        <NavLink to="/cart" aria-label={`Cart, ${cartCount} items`}><ShoppingBag size={19} /><span>Cart</span>{cartCount > 0 && <b>{cartCount}</b>}</NavLink>
        <button type="button" onClick={() => setProfileOpen(true)} aria-label="Open profile"><CircleUserRound size={19} /><span>Profile</span></button>
      </nav>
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
      {showWelcomeGate && (
        <WelcomeGate
          key={`${backend.userId || 'local'}:${location.pathname}:${requestedTable || 'manual-table-flow'}`}
          qrTableId={requestedActiveTable?.id || ''}
          initialName={initialName}
          initialTableError={tableIssue}
          tables={tables}
          restaurantName={restaurantProfile.name}
          restaurantPhone={restaurantProfile.phone}
          supabaseConfigured={backend.configured}
          hasCustomerProfile={hasCustomerProfile}
          onContinue={continueToMenu}
          onCheckAvailability={checkTableAvailability}
          onSaveName={saveCustomerName}
          onNavigate={navigate}
          onEditName={() => setProfileOpen(true)}
        />
      )}
    </div>
  )
}
