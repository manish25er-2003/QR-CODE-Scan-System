import { initialMenu } from '../data/restaurantData.js'

const pad = (value) => String(value).padStart(2, '0')

export function toDateKey(value) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function dateFromKey(key) {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

export function shiftDateKey(key, amount) {
  const date = dateFromKey(key)
  date.setDate(date.getDate() + amount)
  return toDateKey(date)
}

export function formatDateKey(key, options = { dateStyle: 'medium' }) {
  if (!key) return '—'
  return new Intl.DateTimeFormat('en-US', options).format(dateFromKey(key))
}

export function createDateRange(startKey, endKey) {
  return {
    startKey,
    endKey,
    label: `${formatDateKey(startKey)} – ${formatDateKey(endKey)}`,
  }
}

export function getPresetDateRange(preset, now = new Date(), customStart = '', customEnd = '') {
  const todayKey = toDateKey(now)
  const today = dateFromKey(todayKey)
  let startKey = todayKey
  let endKey = todayKey

  if (preset === 'yesterday') {
    startKey = endKey = shiftDateKey(todayKey, -1)
  } else if (preset === 'last7') {
    startKey = shiftDateKey(todayKey, -6)
  } else if (preset === 'last30') {
    startKey = shiftDateKey(todayKey, -29)
  } else if (preset === 'thisWeek' || preset === 'previousWeek') {
    const mondayOffset = (today.getDay() + 6) % 7
    const thisMonday = shiftDateKey(todayKey, -mondayOffset)
    if (preset === 'thisWeek') {
      startKey = thisMonday
    } else {
      endKey = shiftDateKey(thisMonday, -1)
      startKey = shiftDateKey(endKey, -6)
    }
  } else if (preset === 'thisMonth' || preset === 'previousMonth') {
    const thisMonthStart = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-01`
    if (preset === 'thisMonth') {
      startKey = thisMonthStart
    } else {
      endKey = shiftDateKey(thisMonthStart, -1)
      const endDate = dateFromKey(endKey)
      startKey = `${endDate.getFullYear()}-${pad(endDate.getMonth() + 1)}-01`
    }
  } else if (preset === 'thisYear' || preset === 'previousYear') {
    const thisYearStart = `${today.getFullYear()}-01-01`
    if (preset === 'thisYear') {
      startKey = thisYearStart
    } else {
      endKey = shiftDateKey(thisYearStart, -1)
      startKey = `${dateFromKey(endKey).getFullYear()}-01-01`
    }
  } else if (preset === 'custom') {
    startKey = customStart
    endKey = customEnd
  }

  return createDateRange(startKey, endKey)
}

function dayNumber(key) {
  const [year, month, day] = key.split('-').map(Number)
  return Date.UTC(year, month - 1, day) / 86_400_000
}

export function getPreviousDateRange(range) {
  const length = dayNumber(range.endKey) - dayNumber(range.startKey) + 1
  const endKey = shiftDateKey(range.startKey, -1)
  return createDateRange(shiftDateKey(endKey, -(length - 1)), endKey)
}

export function getDateKeysInRange(range) {
  const count = dayNumber(range.endKey) - dayNumber(range.startKey) + 1
  return Array.from({ length: Math.max(0, count) }, (_, index) =>
    shiftDateKey(range.startKey, index),
  )
}

export function deduplicateOrders(orders) {
  const unique = new Map()
  orders.forEach((order) => {
    if (order?.id && !unique.has(order.id)) unique.set(order.id, order)
  })
  return [...unique.values()]
}

export function getEligibleOrders(orders, range) {
  return deduplicateOrders(orders).filter((order) => {
    if (String(order.status).toLowerCase() === 'cancelled') return false
    const dateKey = toDateKey(order.createdAt)
    return dateKey && dateKey >= range.startKey && dateKey <= range.endKey
  })
}

function amount(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export function getOrderRefund(order) {
  if (String(order.paymentStatus).toLowerCase() !== 'refunded') {
    return Math.max(0, amount(order.refundAmount))
  }
  return Math.min(
    Math.max(0, amount(order.total)),
    Math.max(0, amount(order.refundAmount) || amount(order.total)),
  )
}

export function getOrderRevenue(order) {
  return Math.max(0, amount(order.total) - getOrderRefund(order))
}

function getOrderNetSales(order) {
  const subtotal = amount(order.subtotal)
  const discount = Math.max(0, amount(order.discount))
  const total = amount(order.total)
  const refund = getOrderRefund(order)
  const refundedSales = total > 0 ? refund * (subtotal / total) : refund
  return Math.max(0, subtotal - discount - refundedSales)
}

export function summarizeOrders(orders) {
  const summary = deduplicateOrders(orders)
    .filter((order) => String(order.status).toLowerCase() !== 'cancelled')
    .reduce(
      (totals, order) => {
        const orderTotal = Math.max(0, amount(order.total))
        const refund = getOrderRefund(order)
        const paymentStatus = String(order.paymentStatus || 'Unpaid').toLowerCase()
        totals.totalRevenue += getOrderRevenue(order)
        totals.netSales += getOrderNetSales(order)
        totals.totalDiscounts += Math.max(0, amount(order.discount))
        totals.refunds += refund
        totals.totalOrders += 1
        totals.totalItemsSold += (order.items || []).reduce(
          (sum, item) => sum + Math.max(0, amount(item.quantity)),
          0,
        )

        if (paymentStatus === 'paid' || paymentStatus === 'refunded') {
          totals.paymentsReceived += Math.max(0, orderTotal - refund)
          const taxRatio = orderTotal > 0 ? amount(order.tax) / orderTotal : 0
          totals.taxCollected += Math.max(0, amount(order.tax) - refund * taxRatio)
        } else {
          totals.pendingPayments += Math.max(0, orderTotal - refund)
        }

        return totals
      },
      {
        totalRevenue: 0,
        totalOrders: 0,
        totalItemsSold: 0,
        averageOrderValue: 0,
        totalDiscounts: 0,
        taxCollected: 0,
        netSales: 0,
        paymentsReceived: 0,
        pendingPayments: 0,
        refunds: 0,
      },
    )

  summary.averageOrderValue = summary.totalOrders
    ? summary.totalRevenue / summary.totalOrders
    : 0
  return summary
}

function menuLookup(menu) {
  return {
    byId: new Map(menu.map((dish) => [dish.id, dish])),
    byName: new Map(menu.map((dish) => [dish.name, dish])),
  }
}

export function getItemSales(orders, menu = initialMenu) {
  const currentLookup = menuLookup(menu)
  const originalLookup = menuLookup(initialMenu)
  const items = new Map()

  getEligibleOrders(orders, createDateRange('0001-01-01', '9999-12-31')).forEach((order) => {
    (order.items || []).forEach((item) => {
      const originalDish =
        originalLookup.byId.get(item.dishId) ||
        originalLookup.byName.get(item.name) ||
        currentLookup.byId.get(item.dishId) ||
        currentLookup.byName.get(item.name)
      const name = item.name || originalDish?.name || 'Unknown dish'
      const key = item.dishId || name
      const quantity = Math.max(0, amount(item.quantity))
      const unitPrice = Math.max(0, amount(item.unitPrice))
      const row = items.get(key) || {
        key,
        name,
        image: item.image || originalDish?.image || '',
        category: item.category || originalDish?.category || 'Other',
        quantity: 0,
        revenue: 0,
        orderIds: new Set(),
        minUnitPrice: unitPrice,
        maxUnitPrice: unitPrice,
      }

      row.quantity += quantity
      row.revenue += unitPrice * quantity
      row.minUnitPrice = Math.min(row.minUnitPrice, unitPrice)
      row.maxUnitPrice = Math.max(row.maxUnitPrice, unitPrice)
      row.orderIds.add(order.id)
      items.set(key, row)
    })
  })

  return [...items.values()].map(({ orderIds, ...item }) => {
    const revenue = Math.round((item.revenue + Number.EPSILON) * 100) / 100
    return {
      ...item,
      revenue,
      unitPrice: item.quantity ? revenue / item.quantity : 0,
      priceVaries: item.minUnitPrice !== item.maxUnitPrice,
      orderCount: orderIds.size,
    }
  })
}

export function getDailySales(orders, range) {
  const days = new Map(
    getDateKeysInRange(range).map((dateKey) => [
      dateKey,
      { dateKey, revenue: 0, orders: 0, itemsSold: 0 },
    ]),
  )

  getEligibleOrders(orders, range).forEach((order) => {
    const day = days.get(toDateKey(order.createdAt))
    if (!day) return
    day.revenue += getOrderRevenue(order)
    day.orders += 1
    day.itemsSold += (order.items || []).reduce(
      (sum, item) => sum + Math.max(0, amount(item.quantity)),
      0,
    )
  })

  return [...days.values()].map((day) => ({
    ...day,
    revenue: Math.round((day.revenue + Number.EPSILON) * 100) / 100,
  }))
}

export function getMonthlySales(orders, year) {
  return Array.from({ length: 12 }, (_, monthIndex) => {
    const startKey = `${year}-${pad(monthIndex + 1)}-01`
    const nextMonth = new Date(year, monthIndex + 1, 1, 12)
    const endKey = toDateKey(new Date(nextMonth.getFullYear(), nextMonth.getMonth(), 0, 12))
    const summary = summarizeOrders(getEligibleOrders(orders, createDateRange(startKey, endKey)))
    return {
      month: monthIndex + 1,
      label: new Intl.DateTimeFormat('en-US', { month: 'short' }).format(
        new Date(year, monthIndex, 1, 12),
      ),
      ...summary,
    }
  })
}

export function getYearlySales(orders) {
  const years = [...new Set(
    deduplicateOrders(orders)
      .filter((order) => String(order.status).toLowerCase() !== 'cancelled')
      .map((order) => Number(toDateKey(order.createdAt).slice(0, 4)))
      .filter(Number.isInteger),
  )].sort((a, b) => a - b)

  return years.map((year) => {
    const summary = summarizeOrders(
      getEligibleOrders(orders, createDateRange(`${year}-01-01`, `${year}-12-31`)),
    )
    return { year, ...summary }
  })
}

export function getCategorySales(orders, menu = initialMenu) {
  const categories = new Map()
  getItemSales(orders, menu).forEach((item) => {
    categories.set(item.category, (categories.get(item.category) || 0) + item.revenue)
  })
  return [...categories.entries()]
    .map(([name, value]) => ({ name, value: Math.round((value + Number.EPSILON) * 100) / 100 }))
    .sort((a, b) => b.value - a.value)
}

export function getComparison(current, previous) {
  const difference = current - previous
  return {
    difference,
    percent: previous === 0 ? (current === 0 ? 0 : null) : (difference / previous) * 100,
    direction: difference > 0 ? 'up' : difference < 0 ? 'down' : 'flat',
  }
}
