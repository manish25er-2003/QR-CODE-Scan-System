import { useMemo, useState } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Printer,
  Search,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useRestaurant } from '../context/RestaurantContext.jsx'
import { FoodImage, formatCompactCurrency, formatCurrency, formatDate, Modal, RestaurantLogo, StatusBadge, useToast } from '../components/common.jsx'
import { historicalSalesOrders } from '../data/historicalSalesData.js'
import {
  createDateRange,
  deduplicateOrders,
  formatDateKey,
  getCategorySales,
  getComparison,
  getDailySales,
  getEligibleOrders,
  getItemSales,
  getMonthlySales,
  getOrderRefund,
  getPresetDateRange,
  getPreviousDateRange,
  getYearlySales,
  summarizeOrders,
  toDateKey,
} from '../utils/salesAnalytics.js'

const chartColors = ['#e58b45', '#4b8f77', '#7393b3', '#d2ab67', '#a88dba', '#d77768', '#8fa5a3']
const presetOptions = [
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['last7', 'Last 7 days'],
  ['last30', 'Last 30 days'],
  ['thisWeek', 'This week'],
  ['previousWeek', 'Previous week'],
  ['thisMonth', 'This month'],
  ['previousMonth', 'Previous month'],
  ['thisYear', 'This year'],
  ['previousYear', 'Previous year'],
  ['custom', 'Custom date range'],
]
const orderStatuses = ['Received', 'Confirmed', 'Preparing', 'Ready', 'Served']
const moneyTooltip = (value) => formatCurrency(value)

function ComparisonNote({ current, previous }) {
  const comparison = getComparison(current, previous)
  const Icon = comparison.direction === 'down' ? TrendingDown : TrendingUp
  const label =
    comparison.percent === null
      ? 'New activity'
      : `${Math.abs(comparison.percent).toFixed(1)}% vs previous period`
  return (
    <small className={`history-comparison-note ${comparison.direction}`}>
      <Icon size={13} />
      {label}
    </small>
  )
}

function SummaryCard({ label, value, current, previous, hint }) {
  return (
    <article className="history-summary-card">
      <span>{label}</span>
      <strong>{value}</strong>
      {current !== undefined && previous !== undefined
        ? <ComparisonNote current={current} previous={previous} />
        : <small>{hint}</small>}
    </article>
  )
}

function ChartCard({ eyebrow, title, action, children, className = '' }) {
  return (
    <article className={`admin-card history-chart-card ${className}`}>
      <div className="card-heading">
        <div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>
        {action}
      </div>
      {children}
    </article>
  )
}

function Pagination({ page, pageCount, onChange, label }) {
  if (pageCount <= 1) return null
  return (
    <div className="history-pagination" aria-label={`${label} pages`}>
      <span>Page {page} of {pageCount}</span>
      <div>
        <button type="button" className="icon-button" aria-label={`Previous ${label} page`} disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={17} /></button>
        <button type="button" className="icon-button" aria-label={`Next ${label} page`} disabled={page >= pageCount} onClick={() => onChange(page + 1)}><ChevronRight size={17} /></button>
      </div>
    </div>
  )
}

function csvCell(value) {
  let text = String(value ?? '')
  if (/^[=+\-@]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

function downloadReportCsv({
  restaurantName,
  range,
  summary,
  dailyRows,
  monthlyRows,
  itemRows,
  categoryRows,
  yearlyRows,
  orderRows,
}) {
  const rows = [
    ['Restaurant', restaurantName],
    ['Currency', 'INR'],
    ['Sales report', range.label],
    ['Total revenue (INR)', summary.totalRevenue.toFixed(2)],
    ['Total orders', summary.totalOrders],
    ['Items sold', summary.totalItemsSold],
    ['Average order value (INR)', summary.averageOrderValue.toFixed(2)],
    ['Discounts (INR)', summary.totalDiscounts.toFixed(2)],
    ['Tax collected (INR)', summary.taxCollected.toFixed(2)],
    ['Net sales (INR)', summary.netSales.toFixed(2)],
    ['Payments received (INR)', summary.paymentsReceived.toFixed(2)],
    ['Pending payments (INR)', summary.pendingPayments.toFixed(2)],
    ['Refunds (INR)', summary.refunds.toFixed(2)],
    [],
    ['Daily sales'],
    ['Date', 'Orders', 'Items sold', 'Revenue (INR)'],
    ...dailyRows.map((day) => [formatDateKey(day.dateKey), day.orders, day.itemsSold, day.revenue.toFixed(2)]),
    [],
    ['Monthly sales'],
    ['Month', 'Orders', 'Items sold', 'Revenue (INR)', 'Average order value (INR)'],
    ...monthlyRows.map((month) => [month.label, month.totalOrders, month.totalItemsSold, month.totalRevenue.toFixed(2), month.averageOrderValue.toFixed(2)]),
    [],
    ['Yearly sales'],
    ['Year', 'Orders', 'Items sold', 'Revenue (INR)', 'Average order value (INR)'],
    ...yearlyRows.map((year) => [year.year, year.totalOrders, year.totalItemsSold, year.totalRevenue.toFixed(2), year.averageOrderValue.toFixed(2)]),
    [],
    ['Item sales'],
    ['Food item', 'Category', 'Quantity', 'Average unit price (INR)', 'Revenue (INR)', 'Orders'],
    ...itemRows.map((item) => [item.name, item.category, item.quantity, item.unitPrice.toFixed(2), item.revenue.toFixed(2), item.orderCount]),
    [],
    ['Category sales'],
    ['Category', 'Revenue (INR)'],
    ...categoryRows.map((category) => [category.name, category.value.toFixed(2)]),
    [],
    ['Order history'],
    ['Order ID', 'Date', 'Customer', 'Table', 'Items', 'Subtotal (INR)', 'Tax (INR)', 'Discount (INR)', 'Total (INR)', 'Payment', 'Order status'],
    ...orderRows.map((order) => [
      order.id,
      formatDate(order.createdAt),
      order.customerName,
      order.tableId,
      (order.items || []).map((item) => `${item.quantity}x ${item.name}`).join('; '),
      Number(order.subtotal || 0).toFixed(2),
      Number(order.tax || 0).toFixed(2),
      Number(order.discount || 0).toFixed(2),
      Number(order.total || 0).toFixed(2),
      order.paymentStatus || 'Unpaid',
      order.status,
    ]),
  ]
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `sales-history-${range.startKey}-to-${range.endKey}.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function OrderDetail({ order }) {
  return (
    <div className="history-order-detail">
      <div className="history-order-meta">
        <span><small>GUEST</small><strong>{order.customerName || 'Guest'}</strong></span>
        <span><small>TABLE</small><strong>{order.tableId || '—'}</strong></span>
        <span><small>PAYMENT</small><StatusBadge status={order.paymentStatus || 'Unpaid'} /></span>
        <span><small>ORDER STATUS</small><StatusBadge status={order.status} /></span>
      </div>
      <div className="history-order-items">
        {(order.items || []).map((item) => (
          <div className="history-order-item" key={item.id}>
            <FoodImage src={item.image} alt={item.name} />
            <div><strong>{item.name}</strong><small>{item.category || 'Menu item'} · {item.quantity} ordered</small></div>
            <span>{formatCurrency(item.unitPrice)} each</span>
            <b>{formatCurrency(item.unitPrice * item.quantity)}</b>
          </div>
        ))}
      </div>
      <div className="history-order-totals">
        <span>Subtotal <b>{formatCurrency(order.subtotal)}</b></span>
        <span>Tax <b>{formatCurrency(order.tax)}</b></span>
        <span>Discount <b>−{formatCurrency(order.discount || 0)}</b></span>
        <strong>Final amount <b>{formatCurrency(order.total)}</b></strong>
        {getOrderRefund(order) > 0 && <span>Refunded <b>{formatCurrency(getOrderRefund(order))}</b></span>}
      </div>
    </div>
  )
}

export default function AdminSalesHistoryPage() {
  const { orders, menu, restaurantProfile } = useRestaurant()
  const notify = useToast()
  const [preset, setPreset] = useState('thisMonth')
  const [range, setRange] = useState(() => getPresetDateRange('thisMonth'))
  const [customStart, setCustomStart] = useState(() => getPresetDateRange('thisMonth').startKey)
  const [customEnd, setCustomEnd] = useState(() => getPresetDateRange('thisMonth').endKey)
  const [rangeError, setRangeError] = useState('')
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear())
  const [itemSearch, setItemSearch] = useState('')
  const [itemCategory, setItemCategory] = useState('All categories')
  const [itemSort, setItemSort] = useState('revenue-desc')
  const [customerSearch, setCustomerSearch] = useState('')
  const [orderSearch, setOrderSearch] = useState('')
  const [tableFilter, setTableFilter] = useState('All tables')
  const [paymentFilter, setPaymentFilter] = useState('All payments')
  const [statusFilter, setStatusFilter] = useState('All statuses')
  const [dailyPage, setDailyPage] = useState(1)
  const [orderPage, setOrderPage] = useState(1)
  const [selectedDay, setSelectedDay] = useState('')
  const [selectedOrder, setSelectedOrder] = useState(null)
  const todayYear = new Date().getFullYear()
  const dailyPageSize = 14
  const orderPageSize = 15

  const allOrders = useMemo(
    () => deduplicateOrders([...orders, ...historicalSalesOrders]),
    [orders],
  )
  const periodOrders = useMemo(
    () => getEligibleOrders(allOrders, range),
    [allOrders, range],
  )
  const summary = useMemo(() => summarizeOrders(periodOrders), [periodOrders])
  const previousRange = useMemo(() => getPreviousDateRange(range), [range])
  const previousSummary = useMemo(
    () => summarizeOrders(getEligibleOrders(allOrders, previousRange)),
    [allOrders, previousRange],
  )
  const dailyRows = useMemo(() => getDailySales(periodOrders, range), [periodOrders, range])
  const itemRows = useMemo(() => getItemSales(periodOrders, menu), [periodOrders, menu])
  const categoryRows = useMemo(() => getCategorySales(periodOrders, menu), [periodOrders, menu])
  const monthlyRows = useMemo(() => getMonthlySales(allOrders, selectedYear), [allOrders, selectedYear])
  const yearlyRows = useMemo(() => getYearlySales(allOrders), [allOrders])
  const selectedYearRange = useMemo(
    () => createDateRange(`${selectedYear}-01-01`, `${selectedYear}-12-31`),
    [selectedYear],
  )
  const selectedYearOrders = useMemo(
    () => getEligibleOrders(allOrders, selectedYearRange),
    [allOrders, selectedYearRange],
  )
  const selectedYearSummary = useMemo(
    () => summarizeOrders(selectedYearOrders),
    [selectedYearOrders],
  )
  const selectedYearItems = useMemo(
    () => getItemSales(selectedYearOrders, menu),
    [selectedYearOrders, menu],
  )
  const selectedYearCategories = useMemo(
    () => getCategorySales(selectedYearOrders, menu),
    [selectedYearOrders, menu],
  )
  const bestMonth = monthlyRows.reduce(
    (best, month) => month.totalRevenue > best.totalRevenue ? month : best,
    { label: '—', totalRevenue: 0 },
  )
  const topYearItem = [...selectedYearItems].sort((a, b) => b.quantity - a.quantity)[0]
  const topYearCategory = selectedYearCategories[0]
  const monthsElapsed = selectedYear < todayYear ? 12 : Math.max(1, new Date().getMonth() + 1)
  const itemCategoryOptions = [...new Set([
    ...menu.map((dish) => dish.category),
    ...itemRows.map((item) => item.category),
  ])]
  const filteredItems = itemRows
    .filter((item) =>
      (itemCategory === 'All categories' || item.category === itemCategory) &&
      `${item.name} ${item.category}`.toLowerCase().includes(itemSearch.trim().toLowerCase()),
    )
    .sort((a, b) => {
      if (itemSort === 'revenue-asc') return a.revenue - b.revenue
      if (itemSort === 'quantity-desc') return b.quantity - a.quantity
      if (itemSort === 'quantity-asc') return a.quantity - b.quantity
      return b.revenue - a.revenue
    })
  const filteredOrders = periodOrders.filter((order) => {
    const matchesCustomer = (order.customerName || '').toLowerCase().includes(customerSearch.toLowerCase())
    const matchesOrder = `${order.id} ${(order.items || []).map((item) => item.name).join(' ')}`
      .toLowerCase()
      .includes(orderSearch.toLowerCase())
    const matchesTable = tableFilter === 'All tables' || order.tableId === tableFilter
    const matchesPayment = paymentFilter === 'All payments' || order.paymentStatus === paymentFilter
    const matchesStatus = statusFilter === 'All statuses' || order.status === statusFilter
    return matchesCustomer && matchesOrder && matchesTable && matchesPayment && matchesStatus
  })
  const dailyPageCount = Math.max(1, Math.ceil(dailyRows.length / dailyPageSize))
  const visibleDays = dailyRows.slice((dailyPage - 1) * dailyPageSize, dailyPage * dailyPageSize)
  const orderPageCount = Math.max(1, Math.ceil(filteredOrders.length / orderPageSize))
  const visibleOrders = filteredOrders.slice((orderPage - 1) * orderPageSize, orderPage * orderPageSize)
  const selectedDayOrders = selectedDay
    ? getEligibleOrders(allOrders, createDateRange(selectedDay, selectedDay))
    : []
  const selectedDaySummary = summarizeOrders(selectedDayOrders)
  const monthlyChartRows = monthlyRows.map((month) => ({ ...month, monthLabel: month.label }))
  const topItemsChart = [...itemRows]
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 8)
    .map((item) => ({ ...item, shortName: item.name.length > 18 ? `${item.name.slice(0, 16)}…` : item.name }))
  const paymentRows = [
    { name: 'Received', value: summary.paymentsReceived },
    { name: 'Pending', value: summary.pendingPayments },
    { name: 'Refunded', value: summary.refunds },
  ].filter((item) => item.value > 0)
  const years = [...new Set([todayYear, ...yearlyRows.map((item) => item.year)])].sort((a, b) => b - a)

  function changePreset(nextPreset) {
    setPreset(nextPreset)
    setRangeError('')
    setDailyPage(1)
    setOrderPage(1)
    if (nextPreset === 'custom') {
      setCustomStart(range.startKey)
      setCustomEnd(range.endKey)
      return
    }
    const nextRange = getPresetDateRange(nextPreset)
    setRange(nextRange)
    setCustomStart(nextRange.startKey)
    setCustomEnd(nextRange.endKey)
  }

  function applyCustomRange(event) {
    event.preventDefault()
    if (!customStart || !customEnd || customStart > customEnd) {
      const message = 'Choose a valid start and end date.'
      setRangeError(message)
      notify(message, 'warning')
      return
    }
    setRange(getPresetDateRange('custom', new Date(), customStart, customEnd))
    setRangeError('')
    setDailyPage(1)
    setOrderPage(1)
  }

  function resetFilters() {
    const defaultRange = getPresetDateRange('thisMonth')
    setPreset('thisMonth')
    setRange(defaultRange)
    setCustomStart(defaultRange.startKey)
    setCustomEnd(defaultRange.endKey)
    setRangeError('')
    setItemSearch('')
    setItemCategory('All categories')
    setItemSort('revenue-desc')
    setCustomerSearch('')
    setOrderSearch('')
    setTableFilter('All tables')
    setPaymentFilter('All payments')
    setStatusFilter('All statuses')
    setDailyPage(1)
    setOrderPage(1)
  }

  function selectMonth(month) {
    const startKey = `${selectedYear}-${String(month.month).padStart(2, '0')}-01`
    const lastDate = new Date(selectedYear, month.month, 0, 12)
    const endKey = toDateKey(lastDate)
    setPreset('custom')
    setCustomStart(startKey)
    setCustomEnd(endKey)
    setRange(createDateRange(startKey, endKey))
    setDailyPage(1)
    setOrderPage(1)
  }

  function openCsvExport() {
    try {
      downloadReportCsv({
        restaurantName: restaurantProfile.name,
        range,
        summary,
        dailyRows,
        monthlyRows,
        itemRows,
        categoryRows,
        yearlyRows,
        orderRows: periodOrders,
      })
      notify('Sales report downloaded successfully.', 'success')
    } catch (error) {
      console.error('Could not export the sales report.', error)
      notify(error.message || 'Could not export the sales report.', 'error')
    }
  }

  function openPrintDialog() {
    window.print()
  }

  return (
    <div className="admin-page sales-history-page">
      <div className="sales-history-heading">
        <div className="history-title-lockup">
          <span className="brand-mark history-report-mark"><RestaurantLogo /></span>
          <div>
            <span className="history-report-restaurant">{restaurantProfile.name}</span>
            <span className="eyebrow">RESTAURANT BUSINESS INTELLIGENCE</span>
            <h1>Sales History &amp; Analytics</h1>
            <p>Explore your restaurant&apos;s complete sales performance across any date, month, or year.</p>
          </div>
        </div>
        <div className="sales-export-actions">
          <button type="button" className="button button-secondary" onClick={openCsvExport}><FileSpreadsheet size={16} /> Export CSV</button>
          <button type="button" className="button button-secondary" onClick={openPrintDialog}><Download size={16} /> Download PDF report</button>
          <button type="button" className="button button-primary" onClick={openPrintDialog}><Printer size={16} /> Print report</button>
        </div>
      </div>

      <section className="admin-card history-filter-card" aria-label="Sales date filters">
        <div className="history-filter-intro">
          <span className="history-filter-icon"><CalendarDays size={18} /></span>
          <div><strong>Choose a reporting period</strong><small>Sales Report: {range.label}</small></div>
        </div>
        <div className="history-filter-controls">
          <label className="field-label">Date range
            <select className="filter-select" value={preset} onChange={(event) => changePreset(event.target.value)} aria-label="Sales date range">
              {presetOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>
          {preset === 'custom' && (
            <form className="history-custom-range" onSubmit={applyCustomRange}>
              <label className="field-label">From<input type="date" aria-label="Report start date" value={customStart} max={customEnd || undefined} onChange={(event) => setCustomStart(event.target.value)} /></label>
              <span className="history-range-separator">to</span>
              <label className="field-label">Through<input type="date" aria-label="Report end date" value={customEnd} min={customStart || undefined} onChange={(event) => setCustomEnd(event.target.value)} /></label>
              <button type="submit" className="button button-primary">Apply dates</button>
            </form>
          )}
          <button type="button" className="button button-secondary history-reset-button" onClick={resetFilters}>Reset filters</button>
        </div>
        {rangeError && <p className="form-warning" role="status">{rangeError}</p>}
      </section>

      <section className="history-summary-grid" aria-label="Selected period sales summary">
        <SummaryCard label="Total revenue" value={formatCurrency(summary.totalRevenue)} current={summary.totalRevenue} previous={previousSummary.totalRevenue} />
        <SummaryCard label="Total orders" value={summary.totalOrders.toLocaleString()} current={summary.totalOrders} previous={previousSummary.totalOrders} />
        <SummaryCard label="Items sold" value={summary.totalItemsSold.toLocaleString()} current={summary.totalItemsSold} previous={previousSummary.totalItemsSold} />
        <SummaryCard label="Average order value" value={formatCurrency(summary.averageOrderValue)} current={summary.averageOrderValue} previous={previousSummary.averageOrderValue} />
        <SummaryCard label="Total discounts" value={formatCurrency(summary.totalDiscounts)} hint="Applied to recorded orders" />
        <SummaryCard label="Tax collected" value={formatCurrency(summary.taxCollected)} hint="From paid orders" />
        <SummaryCard label="Net sales" value={formatCurrency(summary.netSales)} hint="After discounts and refunds" />
        <SummaryCard label="Payments received" value={formatCurrency(summary.paymentsReceived)} hint="Paid orders, net of refunds" />
        <SummaryCard label="Pending payments" value={formatCurrency(summary.pendingPayments)} hint="Unpaid recorded orders" />
      </section>

      <div className="history-comparison-banner">
        <div><span className="eyebrow">PERIOD COMPARISON</span><strong>{range.label} compared with {previousRange.label}</strong></div>
        <div className="history-comparison-values">
          <span><small>Revenue</small><b className={summary.totalRevenue >= previousSummary.totalRevenue ? 'positive' : 'negative'}>{summary.totalRevenue >= previousSummary.totalRevenue ? '+' : '−'}{formatCurrency(Math.abs(summary.totalRevenue - previousSummary.totalRevenue))}</b></span>
          <span><small>Orders</small><b className={summary.totalOrders >= previousSummary.totalOrders ? 'positive' : 'negative'}>{summary.totalOrders - previousSummary.totalOrders > 0 ? '+' : ''}{summary.totalOrders - previousSummary.totalOrders}</b></span>
          <span><small>Items</small><b className={summary.totalItemsSold >= previousSummary.totalItemsSold ? 'positive' : 'negative'}>{summary.totalItemsSold - previousSummary.totalItemsSold > 0 ? '+' : ''}{summary.totalItemsSold - previousSummary.totalItemsSold}</b></span>
          <span><small>Average order</small><b className={summary.averageOrderValue >= previousSummary.averageOrderValue ? 'positive' : 'negative'}>{summary.averageOrderValue - previousSummary.averageOrderValue > 0 ? '+' : '−'}{formatCurrency(Math.abs(summary.averageOrderValue - previousSummary.averageOrderValue))}</b></span>
        </div>
      </div>

      <section className="history-charts-grid" aria-label="Sales performance charts">
        <ChartCard eyebrow="REVENUE TREND" title="Daily sales" className="history-chart-wide">
          <div className="history-chart-body">
            {dailyRows.some((day) => day.revenue > 0) ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyRows} margin={{ top: 12, right: 12, left: -12, bottom: 0 }}>
                  <defs><linearGradient id="salesRevenueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#e58b45" stopOpacity={0.24} /><stop offset="95%" stopColor="#e58b45" stopOpacity={0.01} /></linearGradient></defs>
                  <CartesianGrid stroke="#edf0f3" strokeDasharray="3 5" vertical={false} />
                  <XAxis dataKey="dateKey" interval={Math.max(0, Math.ceil(dailyRows.length / 10) - 1)} tickFormatter={(value) => formatDateKey(value, { month: 'short', day: 'numeric' })} tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 12 }} />
                  <YAxis tickFormatter={formatCompactCurrency} tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 12 }} />
                  <Tooltip labelFormatter={(value) => formatDateKey(value)} formatter={(value) => [moneyTooltip(value), 'Revenue']} contentStyle={{ borderRadius: 10, border: '1px solid #e8edf2' }} />
                  <Area type="monotone" dataKey="revenue" stroke="#e58b45" strokeWidth={2.5} fill="url(#salesRevenueFill)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : <div className="history-chart-empty">No sales recorded in this period.</div>}
          </div>
        </ChartCard>

        <ChartCard eyebrow="ORDER TRENDS" title="Orders by day">
          <div className="history-chart-body">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailyRows} margin={{ top: 12, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#edf0f3" strokeDasharray="3 5" vertical={false} />
                <XAxis dataKey="dateKey" interval={Math.max(0, Math.ceil(dailyRows.length / 8) - 1)} tickFormatter={(value) => formatDateKey(value, { month: 'short', day: 'numeric' })} tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 12 }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 12 }} />
                <Tooltip labelFormatter={(value) => formatDateKey(value)} formatter={(value) => [value, 'Orders']} />
                <Line type="monotone" dataKey="orders" stroke="#4b8f77" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard eyebrow="YEAR AT A GLANCE" title="Monthly revenue" action={<select className="filter-select history-chart-select" aria-label="Select year for monthly revenue" value={selectedYear} onChange={(event) => setSelectedYear(Number(event.target.value))}>{years.map((year) => <option key={year} value={year}>{year}</option>)}</select>}>
          <div className="history-chart-body">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartRows} margin={{ top: 12, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#edf0f3" strokeDasharray="3 5" vertical={false} />
                <XAxis dataKey="monthLabel" tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 12 }} />
                <YAxis tickFormatter={formatCompactCurrency} tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 12 }} />
                <Tooltip formatter={(value) => [moneyTooltip(value), 'Revenue']} contentStyle={{ borderRadius: 10, border: '1px solid #e8edf2' }} />
                <Bar dataKey="totalRevenue" fill="#e58b45" radius={[5, 5, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard eyebrow="YEAR-OVER-YEAR" title="Annual revenue">
          <div className="history-chart-body">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={yearlyRows} margin={{ top: 12, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#edf0f3" strokeDasharray="3 5" vertical={false} />
                <XAxis dataKey="year" tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 12 }} />
                <YAxis tickFormatter={formatCompactCurrency} tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 12 }} />
                <Tooltip formatter={(value) => [moneyTooltip(value), 'Revenue']} />
                <Bar dataKey="totalRevenue" fill="#7393b3" radius={[5, 5, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard eyebrow="TOP PERFORMERS" title="Items sold">
          <div className="history-chart-body">
            {topItemsChart.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topItemsChart} layout="vertical" margin={{ top: 6, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke="#edf0f3" strokeDasharray="3 5" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#8a94a5', fontSize: 12 }} />
                  <YAxis type="category" dataKey="shortName" width={112} tickLine={false} axisLine={false} tick={{ fill: '#64748b', fontSize: 12 }} />
                  <Tooltip formatter={(value) => [value, 'Items sold']} />
                  <Bar dataKey="quantity" fill="#4b8f77" radius={[0, 5, 5, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            ) : <div className="history-chart-empty">Item performance will appear with sales.</div>}
          </div>
        </ChartCard>

        <ChartCard eyebrow="MENU MIX" title="Category revenue">
          <div className="history-pie-layout">
            <div className="history-pie-chart">
              {categoryRows.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={categoryRows} dataKey="value" nameKey="name" innerRadius={55} outerRadius={82} paddingAngle={3} stroke="none">
                      {categoryRows.map((item, index) => <Cell key={item.name} fill={chartColors[index % chartColors.length]} />)}
                    </Pie>
                    <Tooltip formatter={(value) => formatCurrency(value)} />
                  </PieChart>
                </ResponsiveContainer>
              ) : <div className="history-chart-empty">No category sales in this period.</div>}
            </div>
            <div className="history-chart-legend">{categoryRows.slice(0, 6).map((item, index) => <span key={item.name}><i style={{ backgroundColor: chartColors[index % chartColors.length] }} />{item.name}<b>{formatCurrency(item.value)}</b></span>)}</div>
          </div>
        </ChartCard>

        <ChartCard eyebrow="SETTLEMENTS" title="Payment breakdown">
          <div className="history-pie-layout">
            <div className="history-pie-chart">
              {paymentRows.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={paymentRows} dataKey="value" nameKey="name" innerRadius={55} outerRadius={82} paddingAngle={3} stroke="none">
                      {paymentRows.map((item, index) => <Cell key={item.name} fill={item.name === 'Received' ? '#3d9875' : item.name === 'Pending' ? '#e7b45b' : '#d77768'} />)}
                    </Pie>
                    <Tooltip formatter={(value) => formatCurrency(value)} />
                    <Legend verticalAlign="bottom" height={28} />
                  </PieChart>
                </ResponsiveContainer>
              ) : <div className="history-chart-empty">No payment activity in this period.</div>}
            </div>
            <div className="history-payment-summary">
              <span>Received <b>{formatCurrency(summary.paymentsReceived)}</b></span>
              <span>Pending <b>{formatCurrency(summary.pendingPayments)}</b></span>
              <span>Refunded <b>{formatCurrency(summary.refunds)}</b></span>
            </div>
          </div>
        </ChartCard>
      </section>

      <section className="admin-card history-item-section">
        <div className="card-heading">
          <div><span className="eyebrow">ITEM-LEVEL PERFORMANCE</span><h2>Food item sales</h2><p>Historical quantities and selling prices from orders in this period.</p></div>
          <span className="results-count">{filteredItems.length} items</span>
        </div>
        <div className="history-table-toolbar">
          <label className="admin-search"><Search size={16} /><input value={itemSearch} onChange={(event) => setItemSearch(event.target.value)} placeholder="Search food items..." aria-label="Search food item sales" /></label>
          <select className="filter-select" value={itemCategory} onChange={(event) => setItemCategory(event.target.value)} aria-label="Filter item sales by category">
            <option>All categories</option>{itemCategoryOptions.map((category) => <option key={category}>{category}</option>)}
          </select>
          <select className="filter-select" value={itemSort} onChange={(event) => setItemSort(event.target.value)} aria-label="Sort item sales">
            <option value="revenue-desc">Highest revenue</option><option value="revenue-asc">Lowest revenue</option><option value="quantity-desc">Highest quantity</option><option value="quantity-asc">Lowest quantity</option>
          </select>
        </div>
        <div className="admin-table-wrap history-desktop-table">
          <table className="admin-data-table">
            <thead><tr><th>Food item</th><th>Category</th><th>Quantity sold</th><th>Avg. unit price</th><th>Total revenue</th><th>Orders</th></tr></thead>
            <tbody>{filteredItems.map((item) => <tr key={item.key}>
              <td><div className="history-food-cell"><FoodImage src={item.image} alt={item.name} /><strong>{item.name}</strong></div></td>
              <td>{item.category}</td><td>{item.quantity.toLocaleString()}</td><td>{formatCurrency(item.unitPrice)}{item.priceVaries && <small className="table-subtext">Weighted historical average</small>}</td><td><strong>{formatCurrency(item.revenue)}</strong></td><td>{item.orderCount.toLocaleString()}</td>
            </tr>)}{!filteredItems.length && <tr><td colSpan="6"><div className="history-table-empty">No item sales match these filters.</div></td></tr>}</tbody>
          </table>
        </div>
        <div className="history-item-cards">
          {filteredItems.map((item) => <article className="history-item-card" key={item.key}>
            <FoodImage src={item.image} alt={item.name} />
            <div className="history-item-card-copy"><span>{item.category}</span><strong>{item.name}</strong><small>{item.quantity.toLocaleString()} sold · {item.orderCount.toLocaleString()} orders</small><small>Avg. unit price {formatCurrency(item.unitPrice)}</small></div>
            <b>{formatCurrency(item.revenue)}</b>
          </article>)}
          {!filteredItems.length && <div className="history-table-empty">No item sales match these filters.</div>}
        </div>
      </section>

      <section className="admin-card history-daily-section">
        <div className="card-heading"><div><span className="eyebrow">DAY-BY-DAY</span><h2>Daily sales history</h2><p>Select a date to review the individual guest orders.</p></div><span className="results-count">{dailyRows.length.toLocaleString()} days</span></div>
        <div className="admin-table-wrap history-desktop-table">
          <table className="admin-data-table">
            <thead><tr><th>Date</th><th>Orders</th><th>Items sold</th><th>Total sales</th><th>Details</th></tr></thead>
            <tbody>{visibleDays.map((day) => <tr key={day.dateKey}>
              <td><strong>{formatDateKey(day.dateKey)}</strong></td><td>{day.orders}</td><td>{day.itemsSold}</td><td><strong>{formatCurrency(day.revenue)}</strong></td><td><button type="button" className="history-view-button" onClick={() => setSelectedDay(day.dateKey)}>View day</button></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="history-day-cards">
          {visibleDays.map((day) => <button type="button" className="history-day-card" key={day.dateKey} onClick={() => setSelectedDay(day.dateKey)}>
            <span><strong>{formatDateKey(day.dateKey)}</strong><small>{day.orders} orders · {day.itemsSold} items</small></span><b>{formatCurrency(day.revenue)} <ChevronRight size={16} /></b>
          </button>)}
        </div>
        <Pagination page={dailyPage} pageCount={dailyPageCount} onChange={setDailyPage} label="daily sales" />
      </section>

      <section className="history-year-grid">
        <article className="admin-card history-month-section">
          <div className="card-heading">
            <div><span className="eyebrow">MONTHLY SALES HISTORY</span><h2>Month-by-month</h2><p>Choose any month for its full sales breakdown.</p></div>
            <select className="filter-select history-chart-select" aria-label="Select monthly sales year" value={selectedYear} onChange={(event) => setSelectedYear(Number(event.target.value))}>{years.map((year) => <option key={year} value={year}>{year}</option>)}</select>
          </div>
          <div className="history-month-grid">
            {monthlyRows.map((month) => <button type="button" className="history-month-card" key={month.month} onClick={() => selectMonth(month)}>
              <span>{month.label}</span><strong>{formatCurrency(month.totalRevenue)}</strong><small>{month.totalOrders.toLocaleString()} orders · {month.totalItemsSold.toLocaleString()} items</small><small>{formatCurrency(month.averageOrderValue)} avg. order</small>
            </button>)}
          </div>
        </article>

        <article className="admin-card history-year-section">
          <div className="card-heading"><div><span className="eyebrow">YEARLY OVERVIEW</span><h2>{selectedYear} performance</h2></div><select className="filter-select history-chart-select" aria-label="Select yearly sales summary" value={selectedYear} onChange={(event) => setSelectedYear(Number(event.target.value))}>{years.map((year) => <option key={year} value={year}>{year}</option>)}</select></div>
          <div className="history-year-kpis">
            <span><small>Year revenue</small><strong>{formatCurrency(selectedYearSummary.totalRevenue)}</strong></span>
            <span><small>Total orders</small><strong>{selectedYearSummary.totalOrders.toLocaleString()}</strong></span>
            <span><small>Items sold</small><strong>{selectedYearSummary.totalItemsSold.toLocaleString()}</strong></span>
            <span><small>Average monthly revenue</small><strong>{formatCurrency(selectedYearSummary.totalRevenue / monthsElapsed)}</strong></span>
          </div>
          <div className="history-best-performers">
            <span><small>Best-performing month</small><strong>{bestMonth.label} · {formatCurrency(bestMonth.totalRevenue)}</strong></span>
            <span><small>Highest-selling item</small><strong>{topYearItem ? `${topYearItem.name} · ${topYearItem.quantity.toLocaleString()} sold` : 'No sales recorded'}</strong></span>
            <span><small>Leading category</small><strong>{topYearCategory ? `${topYearCategory.name} · ${formatCurrency(topYearCategory.value)}` : 'No sales recorded'}</strong></span>
          </div>
        </article>
      </section>

      <section className="admin-card history-orders-section">
        <div className="card-heading"><div><span className="eyebrow">TRANSACTION REGISTER</span><h2>Historical orders</h2><p>Every non-cancelled order for {range.label}.</p></div><span className="results-count">{filteredOrders.length.toLocaleString()} orders</span></div>
        <div className="history-order-filters">
          <label className="admin-search"><Search size={16} /><input value={orderSearch} onChange={(event) => { setOrderSearch(event.target.value); setOrderPage(1) }} placeholder="Search order ID or dish..." aria-label="Search orders by ID or dish" /></label>
          <label className="admin-search"><Search size={16} /><input value={customerSearch} onChange={(event) => { setCustomerSearch(event.target.value); setOrderPage(1) }} placeholder="Search customer..." aria-label="Search orders by customer" /></label>
          <select className="filter-select" value={tableFilter} onChange={(event) => { setTableFilter(event.target.value); setOrderPage(1) }} aria-label="Filter order table"><option>All tables</option>{Array.from({ length: 8 }, (_, index) => `TABLE-${String(index + 1).padStart(2, '0')}`).map((table) => <option key={table}>{table}</option>)}</select>
          <select className="filter-select" value={paymentFilter} onChange={(event) => { setPaymentFilter(event.target.value); setOrderPage(1) }} aria-label="Filter order payments"><option>All payments</option><option>Paid</option><option>Unpaid</option><option>Refunded</option></select>
          <select className="filter-select" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setOrderPage(1) }} aria-label="Filter order status"><option>All statuses</option>{orderStatuses.map((status) => <option key={status}>{status}</option>)}</select>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-data-table history-orders-table">
            <thead><tr><th>Order</th><th>Order date &amp; time</th><th>Customer</th><th>Table</th><th>Items</th><th>Subtotal</th><th>Tax</th><th>Discount</th><th>Final amount</th><th>Payment</th><th>Status</th><th>Details</th></tr></thead>
            <tbody>{visibleOrders.map((order) => <tr key={order.id}>
              <td className="mono-text">{order.id}</td><td>{formatDate(order.createdAt)}</td><td>{order.customerName || 'Guest'}</td><td>{order.tableId || '—'}</td><td>{(order.items || []).reduce((sum, item) => sum + item.quantity, 0)}</td><td>{formatCurrency(order.subtotal)}</td><td>{formatCurrency(order.tax)}</td><td>{formatCurrency(order.discount || 0)}</td><td><strong>{formatCurrency(order.total)}</strong></td><td><StatusBadge status={order.paymentStatus || 'Unpaid'} /></td><td><StatusBadge status={order.status} /></td><td><button type="button" className="history-view-button" onClick={() => setSelectedOrder(order)}>View</button></td>
            </tr>)}{!visibleOrders.length && <tr><td colSpan="12"><div className="history-table-empty">No orders match the selected period and filters.</div></td></tr>}</tbody>
          </table>
        </div>
        <div className="history-order-cards">
          {visibleOrders.map((order) => (
            <article className="history-order-card" key={order.id}>
              <div className="history-order-card-heading">
                <div><strong>{order.id}</strong><small>{formatDate(order.createdAt)}</small></div>
                <b>{formatCurrency(order.total)}</b>
              </div>
              <div className="history-order-card-guest">
                <span>{order.customerName || 'Guest'} · {order.tableId || 'No table'}</span>
                <span>{(order.items || []).reduce((sum, item) => sum + item.quantity, 0)} items</span>
              </div>
              <div className="history-order-card-status">
                <StatusBadge status={order.paymentStatus || 'Unpaid'} />
                <StatusBadge status={order.status} />
                <button type="button" className="history-view-button" onClick={() => setSelectedOrder(order)}>View details</button>
              </div>
            </article>
          ))}
          {!visibleOrders.length && <div className="history-table-empty">No orders match the selected period and filters.</div>}
        </div>
        <Pagination page={orderPage} pageCount={orderPageCount} onChange={setOrderPage} label="order history" />
      </section>

      <div className="history-report-footnote">Cancelled orders are excluded. Item prices and categories are read from each order&apos;s saved purchase details; payment totals exclude unpaid bills and account for refunds.</div>

      {selectedDay && (
        <Modal title={`Sales · ${formatDateKey(selectedDay)}`} description={`${selectedDaySummary.totalOrders} orders · ${selectedDaySummary.totalItemsSold} items · ${formatCurrency(selectedDaySummary.totalRevenue)} revenue`} onClose={() => setSelectedDay('')} className="history-detail-modal">
          {selectedDayOrders.length ? <div className="history-modal-order-list">{selectedDayOrders.map((order) => <article key={order.id}><div className="history-modal-order-heading"><div><strong>{order.id}</strong><small>{formatDate(order.createdAt)} · {order.customerName} · {order.tableId}</small></div><b>{formatCurrency(order.total)}</b></div><OrderDetail order={order} /></article>)}</div> : <div className="history-table-empty">No sales were recorded on this date.</div>}
        </Modal>
      )}
      {selectedOrder && (
        <Modal title={`Order ${selectedOrder.id}`} description={`${formatDate(selectedOrder.createdAt)} · ${selectedOrder.customerName || 'Guest'} · ${selectedOrder.tableId || 'No table'}`} onClose={() => setSelectedOrder(null)} className="history-detail-modal">
          <OrderDetail order={selectedOrder} />
        </Modal>
      )}
    </div>
  )
}
