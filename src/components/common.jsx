import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { CheckCircle2, CircleAlert, Info, TriangleAlert, Utensils, X } from 'lucide-react'

const ToastContext = createContext(null)
const toastIcons = {
  success: CheckCircle2,
  error: CircleAlert,
  warning: TriangleAlert,
  info: Info,
}

function ToastItem({ toast, onDismiss }) {
  const [closing, setClosing] = useState(false)
  const Icon = toastIcons[toast.type]

  useEffect(() => {
    if (toast.type === 'error') return undefined
    const duration = toast.type === 'success' ? 4200 : toast.type === 'warning' ? 6000 : 5200
    const timer = window.setTimeout(() => setClosing(true), duration)
    return () => window.clearTimeout(timer)
  }, [toast.id, toast.type])

  return (
    <div
      className={`app-toast app-toast-${toast.type}${closing ? ' is-closing' : ''}`}
      role={toast.type === 'error' || toast.type === 'warning' ? 'alert' : 'status'}
      aria-atomic="true"
      onAnimationEnd={() => {
        if (closing) onDismiss(toast.id)
      }}
    >
      <Icon size={19} aria-hidden="true" />
      <p>{toast.message}</p>
      <button type="button" aria-label="Dismiss notification" onClick={() => setClosing(true)}>
        <X size={17} />
      </button>
    </div>
  )
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const sequence = useRef(0)
  const notify = useCallback((message, type = 'info') => {
    const normalizedType = Object.hasOwn(toastIcons, type) ? type : 'info'
    const normalizedMessage = String(message || '').trim()
    if (!normalizedMessage) return
    const toast = { id: ++sequence.current, message: normalizedMessage, type: normalizedType }
    setToasts((current) => {
      if (current.some((item) => item.message === toast.message && item.type === toast.type)) return current
      return [...current.slice(-2), toast]
    })
  }, [])
  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="app-toast-stack" aria-label="Notifications">
        {toasts.map((toast) => <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />)}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const notify = useContext(ToastContext)
  if (!notify) throw new Error('useToast must be used within ToastProvider.')
  return notify
}

export function formatCurrency(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format(Number(amount) || 0)
}

export function formatCompactCurrency(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    notation: 'compact',
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(Number(amount) || 0)
}

export function formatDate(value, options = {}) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...options,
  }).format(new Date(value))
}

export function PageHeader({ eyebrow, title, description, action }) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="page-heading-action">{action}</div>}
    </div>
  )
}

export function RestaurantLogo({ className = '', alt = '' }) {
  return (
    <span className={`brand-mark restaurant-logo-frame ${className}`}>
      <img
        className="restaurant-logo"
        src="/Fresh%20Harvest%20Chef%20Emblem.png"
        alt={alt}
        decoding="async"
      />
    </span>
  )
}

export function StatusBadge({ status }) {
  const className = status.toLowerCase().replaceAll(' ', '-')
  return <span className={`status-badge status-${className}`}>{status}</span>
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="empty-state">
      {Icon && <span className="empty-icon"><Icon size={22} /></span>}
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  )
}

export function FoodImage({ src, alt, className = '', loading = 'lazy', ...props }) {
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    setUnavailable(false)
  }, [src])

  if (unavailable) {
    return (
      <div className={`food-image-fallback ${className}`} role="img" aria-label={`${alt} photo unavailable`}>
        <Utensils size={20} aria-hidden="true" />
        <span>Photo unavailable</span>
      </div>
    )
  }

  return (
    <img
      {...props}
      className={className}
      src={src}
      alt={alt}
      loading={loading}
      onError={() => setUnavailable(true)}
    />
  )
}

export function Modal({ title, description, onClose, children, className = '' }) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className={`modal ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <header className="modal-header">
          <div>
            <h2 id="modal-title">{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button className="icon-button" type="button" aria-label="Close dialog" onClick={onClose}>
            <X size={19} />
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel = 'Confirm',
  confirmDisabled = false,
  onConfirm,
  onClose,
  danger = false,
}) {
  return (
    <Modal title={title} description={description} onClose={onClose} className="confirm-modal">
      <div className="modal-actions">
        <button className="button button-secondary" type="button" onClick={onClose}>Cancel</button>
        <button className={`button ${danger ? 'button-danger' : 'button-primary'}`} type="button" disabled={confirmDisabled} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  )
}

export function IconButton({ label, children, ...props }) {
  return (
    <button className="icon-button" type="button" aria-label={label} {...props}>
      {children}
    </button>
  )
}
