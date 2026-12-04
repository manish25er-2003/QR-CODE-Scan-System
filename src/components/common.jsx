import { useEffect, useState } from 'react'
import { Utensils, X } from 'lucide-react'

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
    <img
      className={`restaurant-logo ${className}`}
      src="/Fresh%20Harvest%20Chef%20Emblem.png"
      alt={alt}
      decoding="async"
    />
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
  onConfirm,
  onClose,
  danger = false,
}) {
  return (
    <Modal title={title} description={description} onClose={onClose} className="confirm-modal">
      <div className="modal-actions">
        <button className="button button-secondary" type="button" onClick={onClose}>Cancel</button>
        <button className={`button ${danger ? 'button-danger' : 'button-primary'}`} type="button" onClick={onConfirm}>{confirmLabel}</button>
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
