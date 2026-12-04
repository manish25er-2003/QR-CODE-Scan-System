import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, Check, Clock3, MessageCircle, RefreshCw, Send, WifiOff } from 'lucide-react'
import { useRestaurant } from '../context/RestaurantContext.jsx'
import { fetchOrderMessages, supabase } from '../lib/supabase.js'
import { formatDate, Modal, useToast } from './common.jsx'

function messageWithDelivery(message, delivery = 'sent') {
  return { ...message, delivery }
}

export default function OrderChat({ order, onClose }) {
  const { backend, actions } = useRestaurant()
  const notify = useToast()
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const online = backend.online && navigator.onLine
  const unreadCount = useMemo(
    () => messages.filter((message) => message.sender_id !== backend.userId && !message.read_at).length,
    [messages, backend.userId],
  )

  useEffect(() => {
    if (!backend.configured || !backend.ready || !supabase) {
      setLoading(false)
      return undefined
    }

    let active = true
    setLoading(true)
    setError('')
    const channel = supabase
      .channel(`order-chat-${order.id}-${backend.userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'order_messages', filter: `order_id=eq.${order.id}` },
        ({ new: message }) => {
          if (!active) return
          setMessages((current) => current.some((item) => item.id === message.id)
            ? current
            : [...current, messageWithDelivery(message)])
          if (message.sender_id !== backend.userId) {
            void actions.markOrderMessagesRead(order.id).catch((readError) => {
              console.error('Could not mark incoming order messages as read.', readError)
            })
          }
        },
      )
      .subscribe((status, subscriptionError) => {
        if (!active) return
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setError(subscriptionError?.message || 'Live chat disconnected. Messages can still be refreshed when online.')
        } else if (status === 'SUBSCRIBED') {
          setError('')
        }
      })

    async function loadMessages() {
      try {
        const history = await fetchOrderMessages(order.id)
        if (!active) return
        setMessages(history.map((message) => messageWithDelivery(message)))
        setLoading(false)
        if (history.some((message) => message.sender_id !== backend.userId && !message.read_at)) {
          await actions.markOrderMessagesRead(order.id)
          if (active) {
            setMessages((current) => current.map((message) =>
              message.sender_id !== backend.userId && !message.read_at
                ? { ...message, read_at: new Date().toISOString() }
                : message,
            ))
          }
        }
      } catch (loadError) {
        console.error('Could not load the order conversation.', loadError)
        if (active) {
          setError(loadError.message || 'Could not load this conversation.')
          setLoading(false)
        }
      }
    }

    void loadMessages()
    return () => {
      active = false
      void supabase.removeChannel(channel)
    }
  }, [order.id, backend.configured, backend.ready, backend.userId, actions])

  async function deliverMessage(body, localId) {
    setMessages((current) => current.map((message) =>
      message.id === localId ? { ...message, delivery: 'sending' } : message,
    ))
    try {
      const saved = await actions.sendOrderMessage(order.id, body)
      setMessages((current) => current.map((message) =>
        message.id === localId ? messageWithDelivery(saved) : message,
      ))
      setError('')
      notify('Message sent successfully.', 'success')
    } catch (sendError) {
      console.error('Could not send the order message.', sendError)
      setMessages((current) => current.map((message) =>
        message.id === localId
          ? { ...message, delivery: 'failed', deliveryError: sendError.message }
          : message,
      ))
      const message = sendError.message || 'Message failed to send. Please retry.'
      setError(message)
      notify(message, 'error')
    }
  }

  async function submit(event) {
    event.preventDefault()
    const body = draft.trim()
    if (!body || sending || !online || !backend.ready) return
    setDraft('')
    setSending(true)
    const localId = `pending-${globalThis.crypto?.randomUUID?.() || Date.now()}`
    setMessages((current) => [...current, {
      id: localId,
      sender_id: backend.userId,
      body,
      created_at: new Date().toISOString(),
      delivery: 'sending',
    }])
    await deliverMessage(body, localId)
    setSending(false)
  }

  return (
    <Modal title={`Chat about ${order.id}`} description={`${order.tableId} · ${order.customerName}`} onClose={onClose} className="order-chat-modal">
      <div className="order-chat-context"><MessageCircle size={16} /><span>This conversation is private to this order and table.</span></div>
      {!backend.configured && (
        <div className="order-chat-state" role="status">
          <AlertCircle size={18} />
          <div><strong>Shared chat needs Supabase setup</strong><span>Messages are disabled in local demo mode. Configure the Supabase environment and apply the database migration.</span></div>
        </div>
      )}
      {backend.configured && !backend.ready && (
        <div className="order-chat-state" role={backend.error ? 'alert' : 'status'}>
          {backend.error ? <AlertCircle size={18} /> : <Clock3 size={18} />}
          <div><strong>{backend.error ? 'Chat is unavailable' : 'Connecting securely…'}</strong><span>{backend.error || 'Waiting for your authenticated order session.'}</span></div>
        </div>
      )}
      {!online && backend.configured && (
        <div className="order-chat-offline" role="status"><WifiOff size={15} /> You’re offline. Messages will not be queued; reconnect before sending.</div>
      )}
      {error && backend.ready && <p className="form-error order-chat-error" role="alert">{error}</p>}
      <div className="order-chat-messages" aria-live="polite">
        {loading ? (
          <div className="order-chat-empty">Loading conversation…</div>
        ) : messages.length ? messages.map((message) => {
          const own = message.sender_id === backend.userId
          return (
            <article className={`order-chat-message ${own ? 'is-own' : ''}`} key={message.id}>
              <div className="order-chat-message-meta">
                <strong>{own ? 'You' : message.sender_kind === 'staff' ? 'Table & Thyme' : 'Guest'}</strong>
                <time>{formatDate(message.created_at, { dateStyle: undefined, timeStyle: 'short' })}</time>
              </div>
              <p>{message.body}</p>
              {own && (
                <span className={`order-chat-delivery delivery-${message.delivery || 'sent'}`}>
                  {message.delivery === 'sending' ? <><Clock3 size={12} /> Sending</> : message.delivery === 'failed' ? <><AlertCircle size={12} /> Failed</> : <><Check size={12} /> Sent</>}
                </span>
              )}
              {message.delivery === 'failed' && (
                <button className="order-chat-retry" type="button" disabled={!online} onClick={() => deliverMessage(message.body, message.id)}>
                  <RefreshCw size={13} /> Retry
                </button>
              )}
            </article>
          )
        }) : !backend.configured ? (
          <div className="order-chat-empty">No shared messages are stored in demo mode.</div>
        ) : (
          <div className="order-chat-empty">No messages yet. Send a note to the restaurant team.</div>
        )}
      </div>
      <form className="order-chat-compose" onSubmit={submit}>
        <textarea
          aria-label="Message restaurant staff"
          rows="2"
          maxLength="2000"
          placeholder={backend.staffRole ? 'Reply to the guest…' : 'Ask the restaurant a question…'}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          disabled={!backend.configured || !backend.ready || !online || sending}
        />
        <button className="button button-primary" type="submit" disabled={!draft.trim() || !backend.configured || !backend.ready || !online || sending}>
          <Send size={16} /> Send
        </button>
      </form>
      {unreadCount > 0 && <span className="sr-only">{unreadCount} unread messages</span>}
    </Modal>
  )
}
