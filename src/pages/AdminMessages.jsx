import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, MessageCircle, RefreshCw } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState, formatDate, PageHeader, StatusBadge, useToast } from '../components/common.jsx'
import OrderChat from '../components/OrderChat.jsx'
import { useRestaurant } from '../context/RestaurantContext.jsx'
import { supabase } from '../lib/supabase.js'

export default function AdminMessagesPage() {
  const { orders, backend, actions } = useRestaurant()
  const notify = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const [unreadByOrder, setUnreadByOrder] = useState({})
  const [refreshingOrders, setRefreshingOrders] = useState(false)
  const [selectedOrderId, setSelectedOrderId] = useState(searchParams.get('orderId') || '')
  const [error, setError] = useState('')
  const sortedOrders = useMemo(
    () => [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    [orders],
  )
  const selectedOrder = sortedOrders.find((order) => order.id === selectedOrderId)
  const requestedOrderId = searchParams.get('orderId')

  useEffect(() => {
    if (requestedOrderId && sortedOrders.some((order) => order.id === requestedOrderId)) {
      setSelectedOrderId(requestedOrderId)
    }
  }, [requestedOrderId, sortedOrders])

  function openChat(orderId) {
    setSelectedOrderId(orderId)
    setSearchParams({ orderId })
  }

  function closeChat() {
    setSelectedOrderId('')
    setSearchParams({})
  }

  async function refreshOrders() {
    if (refreshingOrders) return
    setRefreshingOrders(true)
    try {
      await actions.refreshOrders()
      notify('Orders refreshed successfully.', 'success')
    } catch (refreshError) {
      console.error('Could not refresh restaurant orders.', refreshError)
      const message = refreshError.message || 'Could not refresh orders.'
      setError(message)
      notify(message, 'error')
    } finally {
      setRefreshingOrders(false)
    }
  }

  useEffect(() => {
    if (!backend.configured || !backend.ready || !backend.staffRole || !supabase) return undefined

    let active = true
    async function loadUnread() {
      try {
        const messages = await actions.loadMessageSummaries()
        if (!active) return
        const counts = {}
        messages.forEach((message) => {
          if (message.sender_id !== backend.userId && !message.read_at) {
            counts[message.order_id] = (counts[message.order_id] || 0) + 1
          }
        })
        setUnreadByOrder(counts)
        setError('')
      } catch (loadError) {
        console.error('Could not load restaurant message indicators.', loadError)
        if (active) setError(loadError.message || 'Could not load message indicators.')
      }
    }

    const channel = supabase
      .channel(`staff-message-indicators-${backend.userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_messages' }, () => {
        void loadUnread()
      })
      .subscribe((status, subscriptionError) => {
        if (!active) return
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setError(subscriptionError?.message || 'Live message indicators are disconnected.')
        }
      })

    void loadUnread()
    return () => {
      active = false
      void supabase.removeChannel(channel)
    }
  }, [backend.configured, backend.ready, backend.staffRole, backend.userId, actions])

  return (
    <div className="admin-page admin-messages-page">
      <PageHeader eyebrow="GUEST ASSISTANCE" title="Order messages" description="Keep each private conversation tied to its order and dining table." action={<Link className="button button-secondary" to="/admin/orders">Live orders <ArrowRight size={15} /></Link>} />
      {!backend.configured && <div className="backend-notice">Local demo mode has no shared chat. Apply the Supabase migration and configure the public project environment variables to message guests.</div>}
      {backend.configured && !backend.ready && <div className="backend-notice" role="status">{backend.error || 'Connecting securely to order conversations…'}</div>}
      {backend.configured && !backend.online && <div className="backend-notice backend-notice-error" role="status">You’re offline. Conversations cannot be loaded or sent until reconnected.</div>}
      {error && <div className="backend-notice backend-notice-error" role="alert">{error}</div>}
      {sortedOrders.length ? (
        <section className="admin-card admin-message-inbox">
          <div className="admin-message-inbox-heading">
            <div><span className="eyebrow">ORDER CONVERSATIONS</span><h2>{sortedOrders.length} recent orders</h2><p>Open an order to read and reply to its private chat.</p></div>
            <button type="button" className="button button-secondary" disabled={!backend.configured || !backend.online || refreshingOrders} onClick={() => void refreshOrders()}><RefreshCw size={15} /> {refreshingOrders ? 'Refreshing…' : 'Refresh orders'}</button>
          </div>
          <div className="admin-message-order-list">
            {sortedOrders.map((order) => (
              <article className="admin-message-order-row" key={order.id}>
                <div className="admin-message-order-copy">
                  <span className="eyebrow">{order.tableId} · {formatDate(order.createdAt, { dateStyle: undefined, timeStyle: 'short' })}</span>
                  <strong>{order.customerName}</strong>
                  <small>{order.id} · {order.items.length} menu items</small>
                </div>
                <StatusBadge status={order.status} />
                {unreadByOrder[order.id] > 0 && <span className="message-unread-badge">{unreadByOrder[order.id]} unread</span>}
                <button className="button button-primary" type="button" onClick={() => openChat(order.id)}><MessageCircle size={15} /> Open chat</button>
              </article>
            ))}
          </div>
          {backend.configured && !backend.loading && !sortedOrders.length && <EmptyState icon={MessageCircle} title="No conversations yet" description="Guest conversations will appear when orders are placed." />}
        </section>
      ) : backend.configured && backend.loading ? null : (
        <EmptyState icon={MessageCircle} title="No orders to discuss" description="Order conversations appear here and remain linked to the guest's order and table." />
      )}
      {selectedOrder && <OrderChat order={selectedOrder} onClose={closeChat} />}
    </div>
  )
}
