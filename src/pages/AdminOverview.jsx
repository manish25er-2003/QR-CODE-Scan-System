import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownRight,
  ArrowRight,
  CalendarDays,
  Check,
  ChefHat,
  Clock3,
  DollarSign,
  Download,
  MoreHorizontal,
  Plus,
  ShoppingBag,
  Table2,
  Utensils,
  UsersRound,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'
import { QRCodeCanvas } from 'qrcode.react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useRestaurant } from '../context/RestaurantContext.jsx'
import { ConfirmDialog, EmptyState, FoodImage, formatCompactCurrency, formatCurrency, formatDate, PageHeader, StatusBadge, Modal, useToast } from '../components/common.jsx'
import {
  assignRemoteReservation,
  checkInRemoteReservation,
  createRemoteTable,
  fetchRestaurantTableBoard,
  fetchRestaurantReservations,
  releaseRemoteTableSession,
  setRemoteTableStatus,
  supabase,
  updateRemoteTable,
} from '../lib/supabase.js'

const chartColors = ['#e58b45', '#7697b9', '#3d9875', '#e7b45b', '#a8b5c5']
const flow = ['Received', 'Confirmed', 'Preparing', 'Ready', 'Served']

function activeForTable(orders, tableId) {
  return orders.find((order) =>
    order.tableId === tableId &&
    order.status !== 'Cancelled' &&
    (order.status !== 'Served' || order.paymentStatus !== 'Paid'),
  )
}

function tableStatus(order) {
  if (!order) return 'Available'
  if (order.status === 'Served' && order.paymentStatus !== 'Paid') return 'Bill Requested'
  if (order.status === 'Ready') return 'Ready'
  if (order.status === 'Received') return 'Ordering'
  if (order.status === 'Confirmed') return 'Occupied'
  return 'Preparing'
}

export function AdminDashboardPage() {
  const { orders, tables, menu, backend } = useRestaurant()
  const revenueData = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date()
      date.setDate(date.getDate() - (6 - index))
      date.setHours(0, 0, 0, 0)
      return {
        date,
        day: date.toLocaleDateString('en-US', { weekday: 'short' }),
        revenue: 0,
        orders: 0,
        paidOrders: 0,
      }
    })

    orders.forEach((order) => {
      if (order.status === 'Cancelled') return
      const orderDate = new Date(order.createdAt)
      const day = days.find((entry) => entry.date.toDateString() === orderDate.toDateString())
      if (!day) return
      day.orders += 1
      if (order.paymentStatus === 'Paid') {
        day.revenue += order.total
        day.paidOrders += 1
      }
    })
    return days
  }, [orders])
  const todayRevenue = revenueData.at(-1)?.revenue || 0
  const activeOrders = orders.filter((order) => !['Served', 'Cancelled'].includes(order.status))
  const occupiedTables = backend.tableManagementReady
    ? tables.filter((table) => table.status === 'occupied').length
    : tables.filter((table) => activeForTable(orders, table.id)).length
  const availableTables = backend.tableManagementReady
    ? tables.filter((table) => table.status === 'available').length
    : tables.length - occupiedTables
  const todaysOrders = orders.filter((order) =>
    order.status !== 'Cancelled' &&
    new Date(order.createdAt).toDateString() === new Date().toDateString(),
  )
  const todayItemsSold = todaysOrders.reduce(
    (sum, order) => sum + order.items.reduce((itemTotal, item) => itemTotal + item.quantity, 0),
    0,
  )
  const weeklyRevenue = revenueData.reduce((sum, day) => sum + day.revenue, 0)
  const weeklyPaidOrders = revenueData.reduce((sum, day) => sum + day.paidOrders, 0)
  const statusData = ['Received', 'Confirmed', 'Preparing', 'Ready', 'Served'].map((status, index) => ({
    name: status,
    value: orders.filter((order) => order.status === status).length,
    color: chartColors[index],
  })).filter((item) => item.value > 0)
  const popularDishes = useMemo(() => {
    const counts = new Map()
    orders.filter((order) => order.status !== 'Cancelled').forEach((order) => order.items.forEach((item) => {
      const current = counts.get(item.name) || { quantity: 0, image: item.image, category: item.category }
      counts.set(item.name, { ...current, quantity: current.quantity + item.quantity })
    }))
    return [...counts.entries()]
      .sort((a, b) => b[1].quantity - a[1].quantity)
      .slice(0, 4)
      .map(([name, sales]) => ({
        name,
        ...sales,
        image: sales.image || menu.find((dish) => dish.name === name)?.image || '',
      }))
  }, [orders, menu])
  const recentOrders = useMemo(
    () => [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5),
    [orders],
  )
  const recentActivity = useMemo(() => orders.flatMap((order) =>
    (order.statusHistory || [])
      .filter((entry) => new Date(entry.at).getTime() <= Date.now())
      .map((entry) => ({ ...entry, orderId: order.id, customerName: order.customerName })),
  ).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 4), [orders])

  const stats = [
    { label: "Today's revenue", value: formatCurrency(todayRevenue), note: 'From paid orders today', icon: DollarSign, tone: 'orange' },
    { label: 'Total orders', value: orders.length.toString(), note: 'All recorded orders', icon: ShoppingBag, tone: 'blue' },
    { label: 'Active orders', value: activeOrders.length.toString(), note: 'In the service queue', icon: Clock3, tone: 'green' },
    { label: 'Items sold', value: todayItemsSold.toString(), note: 'Across today’s orders', icon: Utensils, tone: 'gold' },
    { label: 'Occupied tables', value: occupiedTables.toString(), note: `Of ${tables.length} dining tables`, icon: UsersRound, tone: 'rose' },
    { label: 'Available tables', value: availableTables.toString(), note: 'Ready for the next guests', icon: Table2, tone: 'purple' },
  ]
  const currentWeekday = new Date().toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase()

  return (
    <div className="admin-page">
      <PageHeader
        eyebrow={`${currentWeekday}, SERVICE IS IN FULL SWING`}
        title="Good morning, Alex"
        description="Here’s how things are looking at Table & Thyme today."
        action={<Link to="/admin/orders" className="button button-primary"><Plus size={17} /> View live orders</Link>}
      />
      <section className="stats-grid dashboard-metrics-grid" aria-label="Today's restaurant performance">
        {stats.map(({ label, value, note, icon: Icon, tone }) => (
          <article className="stat-card" key={label}>
            <div className="stat-top"><span className={`stat-icon tone-${tone}`}><Icon size={19} /></span></div>
            <span className="stat-label">{label}</span>
            <strong className="stat-value">{value}</strong>
            <small>{note}</small>
          </article>
        ))}
      </section>

      <section className="dashboard-chart-grid dashboard-primary-grid">
        <article className="admin-card revenue-card">
          <div className="card-heading"><div><span className="eyebrow">WEEKLY PERFORMANCE</span><h2>Revenue overview</h2><p>Paid sales from the last seven service days.</p></div><span className="select-button">Last 7 days <ArrowDownRight size={14} /></span></div>
          <div className="chart-summary"><strong>{formatCurrency(weeklyRevenue)}</strong><span><Check size={14} /> {weeklyPaidOrders} paid <small>{backend.configured ? 'this week' : 'in this demo'}</small></span></div>
          <div className="chart-wrap revenue-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueData} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                <defs><linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#e58b45" stopOpacity={0.19} /><stop offset="95%" stopColor="#e58b45" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid stroke="#edf0f3" strokeDasharray="3 5" vertical={false} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 13 }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 12 }} tickFormatter={formatCompactCurrency} />
                <Tooltip formatter={(value) => [formatCurrency(value), 'Revenue']} contentStyle={{ borderRadius: 10, border: '1px solid #e8edf2', boxShadow: '0 8px 24px #17203312' }} />
                <Area type="monotone" dataKey="revenue" stroke="#e58b45" strokeWidth={2.5} fill="url(#revenueFill)" activeDot={{ r: 5, fill: '#e58b45', stroke: '#fff', strokeWidth: 3 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="admin-card status-chart-card">
          <div className="card-heading"><div><span className="eyebrow">LIVE SERVICE</span><h2>Order status</h2><p>Orders moving through the restaurant.</p></div><Link to="/admin/orders" className="icon-link" aria-label="View all orders"><ArrowRight size={17} /></Link></div>
          <div className="status-chart-wrap">
            {statusData.length ? (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart><Pie data={statusData} dataKey="value" nameKey="name" innerRadius={66} outerRadius={88} paddingAngle={4} stroke="none">{statusData.map((item) => <Cell key={item.name} fill={item.color} />)}</Pie><Tooltip /></PieChart>
                </ResponsiveContainer>
                <div className="chart-center-label"><strong>{activeOrders.length}</strong><span>active</span></div>
              </>
            ) : <EmptyState icon={ShoppingBag} title="No open orders" description="New guest orders will appear here." />}
          </div>
          <div className="legend-list">{statusData.map((item) => <div key={item.name}><span><i style={{ backgroundColor: item.color }} />{item.name}</span><b>{item.value}</b></div>)}</div>
        </article>
      </section>

      <section className="dashboard-bottom-grid">
        <article className="admin-card dashboard-recent-orders">
          <div className="card-heading">
            <div><span className="eyebrow">FRONT OF HOUSE</span><h2>Recent orders</h2><p>Latest guest orders across the dining room.</p></div>
            <Link to="/admin/orders" className="text-link">All orders <ArrowRight size={15} /></Link>
          </div>
          <div className="dashboard-order-list">
            {recentOrders.length ? recentOrders.map((order) => (
              <div className="dashboard-order-row" key={order.id}>
                <div className="dashboard-order-primary">
                  <span className="dashboard-order-id">{order.id}</span>
                  <strong>{order.customerName}</strong>
                  <small>{order.tableId} · {order.items.reduce((sum, item) => sum + item.quantity, 0)} items · {formatDate(order.createdAt, { dateStyle: undefined, timeStyle: 'short' })}</small>
                </div>
                <span className="dashboard-order-total">{formatCurrency(order.total)}</span>
                <StatusBadge status={order.status} />
              </div>
            )) : <EmptyState icon={ShoppingBag} title="No orders yet" description="Guest orders will appear here." />}
          </div>
        </article>

        <article className="admin-card dashboard-table-overview">
          <div className="card-heading">
            <div><span className="eyebrow">DINING ROOM</span><h2>Table occupancy</h2><p>{occupiedTables} occupied of {tables.length} tables.</p></div>
            <Link to="/admin/tables" className="icon-link" aria-label="View all tables"><ArrowRight size={17} /></Link>
          </div>
          <div className="dashboard-occupancy-summary">
            <div><strong>{occupiedTables}</strong><span>In service</span></div>
            <div><strong>{availableTables}</strong><span>Available</span></div>
            <div className="dashboard-occupancy-track"><span style={{ width: `${tables.length ? (occupiedTables / tables.length) * 100 : 0}%` }} /></div>
          </div>
          <div className="dashboard-table-list">
            {tables.map((table) => {
              const order = activeForTable(orders, table.id)
              const status = backend.tableManagementReady ? table.status : order ? 'occupied' : 'available'
              const statusLabel = {
                available: 'Available',
                occupied: 'Occupied',
                reserved: 'Reserved',
                cleaning: 'Cleaning',
              }[status] || 'Available'
              return (
                <div key={table.id}>
                  <span className={`dashboard-table-dot ${status}`} />
                  <strong>{table.id.replace('TABLE-', 'Table ')}</strong>
                  <small>{table.capacity} seats</small>
                  <span className={status === 'available' ? 'table-label-available' : 'table-label-busy'}>{statusLabel}</span>
                </div>
              )
            })}
          </div>
        </article>

        <article className="admin-card dashboard-popular-items">
          <div className="card-heading">
            <div><span className="eyebrow">GUEST FAVOURITES</span><h2>Popular food items</h2><p>Top dishes by quantity ordered.</p></div>
            <Link to="/admin/menu" className="icon-link" aria-label="Browse food menu"><ArrowRight size={17} /></Link>
          </div>
          {popularDishes.length ? (
            <div className="dashboard-popular-list">
              {popularDishes.map((dish, index) => (
                <div className="dashboard-popular-item" key={dish.name}>
                  <FoodImage src={dish.image} alt={dish.name} />
                  <span className="popular-rank">{String(index + 1).padStart(2, '0')}</span>
                  <div><strong>{dish.name}</strong><small>{dish.category || 'Menu favourite'}</small></div>
                  <b>{dish.quantity} sold</b>
                </div>
              ))}
            </div>
          ) : <EmptyState icon={Utensils} title="No dishes sold yet" description="Popular dishes will appear as orders come in." />}
        </article>

        <article className="admin-card dashboard-activity">
          <div className="card-heading">
            <div><span className="eyebrow">SERVICE UPDATES</span><h2>Recent activity</h2><p>Latest order status changes.</p></div>
          </div>
          {recentActivity.length ? (
            <div className="dashboard-activity-list">
              {recentActivity.map((item, index) => (
                <div key={`${item.orderId}-${item.status}-${item.at}-${index}`}>
                  <span className={`activity-marker activity-${item.status.toLowerCase()}`} />
                  <p><strong>{item.orderId}</strong> for {item.customerName} is <b>{item.status.toLowerCase()}</b>.</p>
                  <small>{formatDate(item.at, { dateStyle: undefined, timeStyle: 'short' })}</small>
                </div>
              ))}
            </div>
          ) : <EmptyState icon={Clock3} title="No recent updates" description="Order changes will appear here." />}
        </article>
      </section>
      <section className="dashboard-footer-note"><span className="live-dot" /> {backend.configured ? 'Orders are shared through Supabase.' : 'Demo data is stored in this browser only.'} <Link to="/admin/orders">Review incoming orders <ArrowRight size={14} /></Link></section>
    </div>
  )
}

function OrderCard({ order }) {
  const { actions, backend } = useRestaurant()
  const notify = useToast()
  const statusIndex = flow.indexOf(order.status)
  const nextStatus = order.status === 'Cancelled' ? null : flow[statusIndex + 1]
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [updating, setUpdating] = useState(false)
  const [statusError, setStatusError] = useState('')
  const canAdvance = !backend.configured || ['admin', 'kitchen'].includes(backend.staffRole)
  const preparingEntry = order.statusHistory?.filter((item) => item.status === 'Preparing').at(-1)
  const elapsedMinutes = Math.max(0, Math.floor((now - new Date(order.createdAt).getTime()) / 60_000))
  const preparationMinutes = order.status === 'Preparing' && preparingEntry
    ? Math.max(0, Math.floor((now - new Date(preparingEntry.at).getTime()) / 60_000))
    : null

  useEffect(() => {
    if (['Served', 'Cancelled'].includes(order.status)) return undefined
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [order.status])

  async function changeStatus(status) {
    setUpdating(true)
    setStatusError('')
    try {
      await actions.updateOrderStatus(order.id, status)
      notify(`${order.id} updated to ${status.toLowerCase()}.`, 'success')
      return true
    } catch (error) {
      console.error(`Could not update order ${order.id} to ${status}.`, error)
      const message = error.message || 'This order could not be updated.'
      setStatusError(message)
      notify(message, 'error')
      return false
    } finally {
      setUpdating(false)
    }
  }

  async function cancelOrder() {
    if (await changeStatus('Cancelled')) setConfirmCancel(false)
  }

  return (
    <article className="order-kanban-card">
      <div className="order-card-top"><div><strong>{order.id}</strong><small>{formatDate(order.createdAt, { dateStyle: undefined, timeStyle: 'short' })}</small></div><button className="icon-button small-icon-button" type="button" aria-label={`View details for ${order.id}`} onClick={() => setDetailsOpen(true)}><MoreHorizontal size={17} /></button></div>
      <div className="order-card-guest"><span className="guest-initial">{order.customerName.charAt(0)}</span><div><strong>{order.customerName}</strong><small>{order.tableId}</small></div><StatusBadge status={order.status} /></div>
      <div className="order-preparation-time"><Clock3 size={13} /> {preparationMinutes !== null ? `Preparing for ${preparationMinutes} min · ${elapsedMinutes} min since order` : `${elapsedMinutes} min since order`}</div>
      <div className="order-card-items">
        {order.items.map((item) => <div key={item.id}><span><b>{item.quantity}×</b> {item.name}</span><strong>{formatCurrency(item.unitPrice * item.quantity)}</strong>{item.options?.extras?.length > 0 && <small>{item.options.extras.join(', ')}</small>}{item.options?.instructions && <small>Note: {item.options.instructions}</small>}</div>)}
      </div>
      <div className="order-card-total"><span>Total</span><strong>{formatCurrency(order.total)}</strong></div>
      <div className="order-card-actions">
        {nextStatus && canAdvance && <button className="button button-primary button-small" type="button" disabled={updating} onClick={() => changeStatus(nextStatus)}>{updating ? 'Updating…' : nextStatus === 'Confirmed' ? 'Accept order' : nextStatus === 'Preparing' ? 'Start preparing' : nextStatus === 'Ready' ? 'Mark as ready' : 'Mark as served'} {!updating && <ArrowRight size={14} />}</button>}
        {!['Served', 'Cancelled'].includes(order.status) && <button className="cancel-order-button" type="button" disabled={updating} onClick={() => setConfirmCancel(true)}><X size={14} /> Cancel</button>}
      </div>
      {statusError && <p className="form-error" role="alert">{statusError}</p>}
      {detailsOpen && (
        <Modal title={`Order ${order.id}`} description="Guest and kitchen details" onClose={() => setDetailsOpen(false)} className="order-details-modal">
          <div className="order-details-meta">
            <div><span>GUEST</span><strong>{order.customerName}</strong></div>
            <div><span>TABLE</span><strong>{order.tableId}</strong></div>
            <div><span>PLACED</span><strong>{formatDate(order.createdAt)}</strong></div>
            <div><span>STATUS</span><StatusBadge status={order.status} /></div>
          </div>
          <div className="order-details-items">
            {order.items.map((item) => (
              <div key={item.id}>
                <span><b>{item.quantity} ×</b> {item.name}</span>
                <strong>{formatCurrency(item.unitPrice * item.quantity)}</strong>
                {item.options?.size && item.options.size !== 'Regular' && <small>{item.options.size}</small>}
                {item.options?.extras?.length > 0 && <small>{item.options.extras.join(', ')}</small>}
                {item.options?.instructions && <small>Note: {item.options.instructions}</small>}
              </div>
            ))}
          </div>
          <div className="order-details-total"><span>Order total</span><strong>{formatCurrency(order.total)}</strong></div>
        </Modal>
      )}
      {confirmCancel && <ConfirmDialog title="Cancel this order?" description={`${order.id} for ${order.customerName} will be marked as cancelled.`} confirmLabel={updating ? 'Cancelling…' : 'Cancel order'} confirmDisabled={updating} danger onClose={() => { if (!updating) setConfirmCancel(false) }} onConfirm={() => void cancelOrder()} />}
    </article>
  )
}

export function AdminOrdersPage() {
  const { orders, backend } = useRestaurant()
  const active = orders.filter((order) => !['Served', 'Cancelled'].includes(order.status))
  const columns = ['Received', 'Confirmed', 'Preparing', 'Ready']

  return (
    <div className="admin-page">
      <PageHeader eyebrow="FRONT OF HOUSE" title="Live orders" description="Keep the service moving. Updates are reflected on the guest’s tracking page." action={<span className="live-indicator"><i /> {active.length} active</span>} />
      <div className="orders-toolbar"><div><span className="live-dot" /> {backend.configured ? backend.online ? 'Orders update live from the shared restaurant database.' : 'Offline — live order updates are paused.' : 'Local demo orders are stored in this browser only.'}</div><Link to="/admin/billing" className="text-link">Go to billing <ArrowRight size={15} /></Link></div>
      {active.length === 0 ? (
        <EmptyState icon={ShoppingBag} title="All caught up" description="New guest orders will appear here as soon as they’re placed." />
      ) : (
        <div className="kanban-board">
          {columns.map((status) => {
            const columnOrders = active.filter((order) => order.status === status)
            return (
              <section className="kanban-column" key={status}>
                <header className="kanban-column-header"><span className={`kanban-status-dot status-dot-${status.toLowerCase()}`} /><h2>{status === 'Received' ? 'New orders' : status === 'Ready' ? 'Ready to serve' : status}</h2><b>{columnOrders.length}</b></header>
                <div className="kanban-column-body">
                  {columnOrders.map((order) => <OrderCard key={order.id} order={order} />)}
                  {!columnOrders.length && <div className="kanban-empty">No orders here right now</div>}
                </div>
              </section>
            )
          })}
        </div>
      )}
      <div className="served-orders-strip"><Check size={17} /><span><strong>{orders.filter((order) => order.status === 'Served').length} served orders</strong> are available in billing and reports.</span><Link to="/admin/billing">View billing <ArrowRight size={14} /></Link></div>
    </div>
  )
}

export function AdminKitchenPage() {
  const { orders, backend } = useRestaurant()
  const stages = [
    { status: 'Received', title: 'New orders', hint: 'Awaiting acceptance' },
    { status: 'Confirmed', title: 'Accepted', hint: 'Ready for the kitchen' },
    { status: 'Preparing', title: 'Preparing', hint: 'In progress now' },
    { status: 'Ready', title: 'Ready to serve', hint: 'Waiting for collection' },
    { status: 'Served', title: 'Served', hint: 'Completed tickets' },
  ]
  const activeOrders = orders.filter((order) => order.status !== 'Cancelled')
  const cancelledOrders = orders.filter((order) => order.status === 'Cancelled')

  return (
    <div className="admin-page kitchen-page">
      <PageHeader
        eyebrow="KITCHEN DISPLAY SYSTEM"
        title="Kitchen display"
        description="A clear service queue for new tickets, preparation and hand-off."
        action={<span className="live-indicator"><i /> {activeOrders.length} in progress</span>}
      />
      <div className="kitchen-summary-grid">
        {stages.map(({ status, title, hint }) => {
          const count = activeOrders.filter((order) => order.status === status).length
          return (
            <div className={`kitchen-summary-card kitchen-${status.toLowerCase()}`} key={status}>
              <span className="kanban-status-dot" />
              <div><strong>{count}</strong><span>{title}</span><small>{hint}</small></div>
            </div>
          )
        })}
      </div>
      <div className="orders-toolbar kitchen-toolbar">
        <div><ChefHat size={15} /> {backend.configured ? backend.online ? 'Live tickets shared with the front-of-house order board.' : 'Offline — live tickets are paused.' : 'Local demo tickets stay in this browser; Supabase enables shared kitchen updates.'}</div>
        <Link to="/admin/orders" className="text-link">Front of house <ArrowRight size={15} /></Link>
      </div>
      <div className="kanban-board kitchen-board">
        {stages.map(({ status, title }) => {
          const stageOrders = activeOrders.filter((order) => order.status === status)
          return (
            <section className={`kanban-column kitchen-column kitchen-column-${status.toLowerCase()}`} key={status}>
              <header className="kanban-column-header">
                <span className={`kanban-status-dot status-dot-${status.toLowerCase()}`} />
                <h2>{title}</h2><b>{stageOrders.length}</b>
              </header>
              <div className="kanban-column-body">
                {stageOrders.map((order) => <OrderCard key={order.id} order={order} />)}
                {!stageOrders.length && <div className="kanban-empty">No tickets in this stage</div>}
              </div>
            </section>
          )
        })}
      </div>
      {cancelledOrders.length > 0 && (
        <section className="kitchen-cancelled-strip" aria-label="Cancelled orders">
          <strong>{cancelledOrders.length} cancelled {cancelledOrders.length === 1 ? 'order' : 'orders'}</strong>
          <span>{cancelledOrders.slice(0, 4).map((order) => `${order.id} · ${order.tableId}`).join('  ·  ')}</span>
        </section>
      )}
    </div>
  )
}

function TableQrModal({ table, onClose }) {
  const canvasRef = useRef(null)
  const publicOrigin = import.meta.env.VITE_PUBLIC_URL?.trim().replace(/\/+$/, '')
  const query = `?table=${encodeURIComponent(table.id)}`
  const url = publicOrigin
    ? `${publicOrigin}/${query}`
    : Capacitor.isNativePlatform()
      ? `tableandthyme:///${query}`
      : `${window.location.origin}/${query}`

  function downloadQr() {
    const canvas = canvasRef.current
    if (!canvas) return
    const link = document.createElement('a')
    link.download = `${table.id.toLowerCase()}-qr.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
  }

  return (
    <Modal title={`QR for ${table.id}`} description="Print this code and place it on the table." onClose={onClose} className="qr-modal">
      <div className="qr-preview"><QRCodeCanvas ref={canvasRef} value={url} size={210} level="H" includeMargin imageSettings={{ src: '/favicon.svg', height: 30, width: 30, excavate: true }} /></div>
      <div className="qr-url-box">{url}</div>
      <button className="button button-primary button-wide" type="button" onClick={downloadQr}><Download size={16} /> Download QR code</button>
    </Modal>
  )
}

export function AdminTablesPage() {
  const { tables, orders, backend, actions } = useRestaurant()
  const notify = useToast()
  const [tableBoard, setTableBoard] = useState([])
  const [reservationList, setReservationList] = useState([])
  const [boardError, setBoardError] = useState('')
  const [selectedTable, setSelectedTable] = useState(null)
  const [tableEditorOpen, setTableEditorOpen] = useState(false)
  const [editingTable, setEditingTable] = useState(null)
  const [tableNumber, setTableNumber] = useState('')
  const [capacity, setCapacity] = useState('2')
  const [saving, setSaving] = useState(false)
  const [busyTableId, setBusyTableId] = useState('')
  const [assignmentTargets, setAssignmentTargets] = useState({})
  const isAdmin = backend.staffRole === 'admin'

  const refreshBoard = useCallback(async () => {
    const [board, reservations] = await Promise.all([
      fetchRestaurantTableBoard(),
      fetchRestaurantReservations(),
    ])
    setTableBoard(board)
    setReservationList(reservations)
    setBoardError('')
    return board
  }, [])

  useEffect(() => {
    if (!backend.configured || !backend.ready || !backend.tableManagementReady || !backend.staffRole) return undefined
    let active = true
    const refresh = () => {
      void refreshBoard().catch((error) => {
        console.error('Could not refresh the restaurant floor plan.', error)
        if (active) setBoardError(error.message || 'Could not load the live table board.')
      })
    }
    const channel = supabase
      .channel('admin-restaurant-table-board')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurant_tables' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'table_reservations' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'table_sessions' }, refresh)
      .subscribe()
    const refreshInterval = window.setInterval(refresh, 60_000)
    refresh()
    return () => {
      active = false
      window.clearInterval(refreshInterval)
      void supabase.removeChannel(channel)
    }
  }, [backend.configured, backend.ready, backend.tableManagementReady, backend.staffRole, refreshBoard])

  const boardByTableId = new Map(tableBoard.map((row) => [row.table_id, row]))
  const tableEntries = tables.map((table) => {
    const live = backend.configured ? boardByTableId.get(table.databaseId) : null
    const order = activeForTable(orders, table.id)
    const status = live
      ? live.status.charAt(0).toUpperCase() + live.status.slice(1)
      : backend.configured ? 'Available' : tableStatus(order)
    return { table, live, order, status }
  })
  const availableCount = tableEntries.filter(({ status }) => status === 'Available').length

  function openTableEditor(table = null) {
    setEditingTable(table)
    setTableNumber(table?.id || '')
    setCapacity(String(table?.capacity || 2))
    setTableEditorOpen(true)
  }

  async function saveTable(event) {
    event.preventDefault()
    setSaving(true)
    try {
      if (editingTable) {
        await updateRemoteTable(editingTable.databaseId, tableNumber, Number(capacity))
      } else {
        await createRemoteTable(tableNumber, Number(capacity))
      }
      await actions.refreshTables()
      await refreshBoard()
      setTableEditorOpen(false)
      notify(editingTable ? 'Table details updated.' : 'Table added to the dining room.', 'success')
    } catch (error) {
      console.error('Could not save restaurant table details.', error)
      notify(error.message || 'Could not save this table.', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function runTableAction(table, action, successMessage) {
    setBusyTableId(table.id)
    try {
      await action()
      await actions.refreshTables()
      await refreshBoard()
      notify(successMessage, 'success')
    } catch (error) {
      console.error(`Could not update ${table.id}.`, error)
      notify(error.message || `Could not update ${table.id}.`, 'error')
    } finally {
      setBusyTableId('')
    }
  }

  return (
    <div className="admin-page">
      <PageHeader
        eyebrow="FLOOR PLAN"
        title="Tables"
        description={`${availableCount} of ${tables.length} tables are available now.`}
        action={isAdmin && backend.tableManagementReady ? <button className="button button-primary" type="button" onClick={() => openTableEditor()}><Plus size={16} /> Add table</button> : null}
      />
      <div className="table-status-legend">
        <span><i className="legend-available" />Available</span>
        <span><i className="legend-occupied" />Occupied</span>
        <span><i className="legend-ready" />Reserved</span>
        <span><i className="legend-bill" />Cleaning</span>
      </div>
      {backend.configured && !backend.ready && <div className="backend-notice" role="status">{backend.error || 'Connecting to live restaurant tables…'}</div>}
      {backend.configured && backend.ready && !backend.tableManagementReady && <div className="backend-notice backend-notice-error" role="alert">Persistent table management is not enabled in this Supabase project yet. Apply the table/reservation migration from the setup guide, then reload. {backend.tableManagementError}</div>}
      {boardError && <div className="backend-notice backend-notice-error" role="alert">{boardError}</div>}
      {backend.configured && backend.ready && !backend.staffRole && <div className="backend-notice backend-notice-error" role="alert">Staff access is required to view reservation names and manage tables.</div>}
      {(!backend.configured || backend.tableManagementReady) && <div className="admin-tables-grid">
        {tableEntries.map(({ table, live, order, status }) => {
          const busy = busyTableId === table.id
          const customerName = live?.customer_name || order?.customerName
          const checkInOpen = live?.reservation_starts_at
            && new Date(live.reservation_starts_at) <= new Date(Date.now() + 30 * 60_000)
            && new Date(live.reservation_ends_at) > new Date()
          return (
            <article className={`admin-table-card table-${status.toLowerCase().replaceAll(' ', '-')}`} key={table.databaseId || table.id}>
              <div className="table-card-top"><span className="table-card-number"><Table2 size={17} />{table.id}</span><StatusBadge status={status} /></div>
              <div className="table-seats"><UsersRound size={15} /> Seats up to {table.capacity}</div>
              <div className="table-occupancy"><div className="occupancy-track"><span style={{ width: live?.guest_count ? `${Math.min(100, (live.guest_count / table.capacity) * 100)}%` : order ? `${Math.min(100, (1 / table.capacity) * 100)}%` : '0%' }} /></div><span>{live?.guest_count || (order ? 1 : 0)} guests</span></div>
              {live?.session_id && (
                <div className="table-session-meta">
                  <span>Session <strong>{live.session_id.slice(0, 8)}</strong></span>
                  <span>Order <strong>{order?.status || 'No active order'}</strong></span>
                  <span>Payment <strong>{order?.paymentStatus || 'Not recorded'}</strong></span>
                </div>
              )}
              {customerName ? (
                <div className="table-active-order"><div><small>{status === 'Occupied' ? 'DINING SESSION' : 'RESERVATION'}</small><strong>{customerName}</strong><span>{live?.reservation_starts_at ? formatDate(live.reservation_starts_at) : order ? `${order.id} · ${order.status}` : `${live?.guest_count || 0} guests`}</span></div>{order && <b>{formatCurrency(order.total)}</b>}</div>
              ) : <div className="table-available-note"><span className="live-dot" />{status === 'Cleaning' ? 'Being cleaned' : 'Ready for guests'}</div>}
              {backend.configured && live && (
                <div className="table-management-actions">
                  {live.status === 'occupied' && live.session_id && (
                    <button className="button button-secondary button-wide" type="button" disabled={busy} onClick={() => void runTableAction(table, () => releaseRemoteTableSession(live.session_id), 'Table released.')}>
                      {busy ? 'Checking out…' : 'Complete Customer Visit'}
                    </button>
                  )}
                  {live.status === 'reserved' && live.reservation_id && (
                    <>
                      <button className="button button-primary button-wide" type="button" disabled={busy || !checkInOpen} title={checkInOpen ? 'Check in this guest' : 'Check-in opens 30 minutes before the reservation'} onClick={() => void runTableAction(table, () => checkInRemoteReservation(live.reservation_id), 'Guest checked in.')}>
                        {busy ? 'Updating…' : 'Check in guest'}
                      </button>
                      <div className="reservation-reassign">
                        <select aria-label={`Reassign ${table.id} reservation`} value={assignmentTargets[live.reservation_id] || ''} onChange={(event) => setAssignmentTargets((current) => ({ ...current, [live.reservation_id]: event.target.value }))}>
                          <option value="">Reassign table…</option>
                          {tables.filter((candidate) => candidate.databaseId !== table.databaseId && candidate.capacity >= (live.guest_count || 1) && candidate.status !== 'cleaning').map((candidate) => (
                            <option key={candidate.databaseId} value={candidate.databaseId}>{candidate.id} · {candidate.capacity} seats</option>
                          ))}
                        </select>
                        <button className="button button-secondary" type="button" disabled={busy || !assignmentTargets[live.reservation_id]} onClick={() => void runTableAction(table, () => assignRemoteReservation(live.reservation_id, assignmentTargets[live.reservation_id]), 'Reservation table reassigned.')}>Assign</button>
                      </div>
                    </>
                  )}
                  {live.status === 'cleaning' && (
                    <button className="button button-secondary button-wide" type="button" disabled={busy} onClick={() => void runTableAction(table, () => setRemoteTableStatus(table.databaseId, 'available'), 'Table marked available.')}>
                      {busy ? 'Updating…' : 'Mark available'}
                    </button>
                  )}
                  {live.status === 'available' && (
                    <button className="button button-secondary button-wide" type="button" disabled={busy} onClick={() => void runTableAction(table, () => setRemoteTableStatus(table.databaseId, 'cleaning'), 'Table marked for cleaning.')}>
                      {busy ? 'Updating…' : 'Mark cleaning'}
                    </button>
                  )}
                </div>
              )}
              <div className="table-card-footer">
                <button className="button button-secondary table-qr-button" type="button" onClick={() => setSelectedTable(table)}><span>Generate QR</span><ArrowRight size={15} /></button>
                {isAdmin && <button className="button button-secondary table-edit-button" type="button" onClick={() => openTableEditor(table)}>Edit</button>}
              </div>
            </article>
          )
        })}
      </div>}
      {backend.configured && backend.tableManagementReady && backend.staffRole && (
        <section className="admin-card reservation-admin-list">
          <div className="card-heading"><div><span className="eyebrow">FRONT OF HOUSE</span><h2>Upcoming reservations</h2><p>Confirmed and checked-in bookings for the dining room.</p></div><span className="live-indicator"><CalendarDays size={15} /> {reservationList.length} bookings</span></div>
          {reservationList.length ? (
            <div className="reservation-admin-rows">
              {reservationList.map((reservation) => {
                const canCheckIn = reservation.status === 'confirmed'
                  && new Date(reservation.starts_at) <= new Date(Date.now() + 30 * 60_000)
                  && new Date(reservation.ends_at) > new Date()
                const table = { id: reservation.table_number, databaseId: reservation.table_id }
                return (
                  <div className="reservation-admin-row" key={reservation.reservation_id}>
                    <div><strong>{reservation.customer_name}</strong><span>{reservation.table_number} · {reservation.guest_count} guests</span></div>
                    <time>{formatDate(reservation.starts_at)}</time>
                    <StatusBadge status={reservation.status.replace('_', ' ')} />
                    {reservation.status === 'confirmed' && (
                      <button className="button button-secondary" type="button" disabled={!canCheckIn || busyTableId === table.id} title={canCheckIn ? 'Check in this guest' : 'Check-in opens 30 minutes before the reservation'} onClick={() => void runTableAction(table, () => checkInRemoteReservation(reservation.reservation_id), 'Guest checked in.')}>
                        Check in
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          ) : <EmptyState icon={CalendarDays} title="No upcoming reservations" description="New customer bookings will appear here in real time." />}
        </section>
      )}
      {tableEditorOpen && isAdmin && backend.tableManagementReady && (
        <Modal title={editingTable?.databaseId ? 'Edit restaurant table' : 'Add restaurant table'} description="Set the table label and seating capacity." onClose={() => !saving && setTableEditorOpen(false)}>
          <form className="table-editor-form" onSubmit={saveTable}>
            <label className="field-label" htmlFor="managed-table-number">Table number
              <input id="managed-table-number" required maxLength={30} pattern="TABLE-[A-Za-z0-9-]{1,24}" placeholder="TABLE-09" value={tableNumber} onChange={(event) => setTableNumber(event.target.value.toUpperCase())} />
            </label>
            <label className="field-label" htmlFor="managed-table-capacity">Seating capacity
              <input id="managed-table-capacity" type="number" min="1" max="40" required value={capacity} onChange={(event) => setCapacity(event.target.value)} />
            </label>
            <button className="button button-primary button-wide" type="submit" disabled={saving}>{saving ? 'Saving…' : editingTable?.databaseId ? 'Save table' : 'Add table'}</button>
          </form>
        </Modal>
      )}
      {selectedTable && <TableQrModal table={selectedTable} onClose={() => setSelectedTable(null)} />}
    </div>
  )
}
