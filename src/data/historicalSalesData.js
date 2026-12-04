import { initialMenu } from './restaurantData.js'
import { calculateOrderTotals, roundCurrency } from '../utils/pricing.js'

const firstNames = [
  'Avery', 'Camila', 'Daniel', 'Eleanor', 'Gabriel', 'Harper', 'Isla', 'Julian',
  'Maya', 'Nora', 'Oliver', 'Priya', 'Rafael', 'Sofia', 'Theo', 'Zoe',
]
const lastNames = [
  'Adams', 'Bennett', 'Chen', 'Davis', 'Ellis', 'Foster', 'Garcia', 'Hayes',
  'Ibrahim', 'Kim', 'Lewis', 'Patel', 'Reed', 'Shah', 'Turner', 'Wright',
]
function seededNumber(seed, index) {
  let value = (seed + Math.imul(index + 1, 0x9e3779b9)) >>> 0
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return (value ^ (value >>> 16)) >>> 0
}

function makeHistoricalOrder(date, ticket) {
  const dateSeed = date.getFullYear() * 10_000 + (date.getMonth() + 1) * 100 + date.getDate()
  const seed = seededNumber(dateSeed, ticket)
  const orderId = `HIST-${dateSeed}-${ticket + 1}`
  const itemCount = 1 + (seededNumber(seed, 1) % 2)
  const firstDishIndex = seededNumber(seed, 2) % initialMenu.length
  const items = Array.from({ length: itemCount }, (_, index) => {
    let dishIndex = index === 0
      ? firstDishIndex
      : seededNumber(seed, index + 2) % initialMenu.length
    if (index > 0 && dishIndex === firstDishIndex) {
      dishIndex = (dishIndex + 1) % initialMenu.length
    }
    const dish = initialMenu[dishIndex]
    return {
      id: `${orderId}-ITEM-${index + 1}`,
      dishId: dish.id,
      name: dish.name,
      category: dish.category,
      image: dish.image,
      unitPrice: dish.price,
      quantity: 1 + (seededNumber(seed, index + 5) % 3),
      options: { size: 'Regular', extras: [], instructions: '' },
    }
  })
  const subtotal = roundCurrency(
    items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
  )
  const discount = seededNumber(seed, 8) % 7 === 0 ? roundCurrency(subtotal * 0.05) : 0
  const totals = calculateOrderTotals(subtotal)
  const total = roundCurrency(Math.max(0, totals.total - discount))
  const paymentRoll = seededNumber(seed, 9) % 100
  const paymentStatus = paymentRoll < 88 ? 'Paid' : paymentRoll < 97 ? 'Unpaid' : 'Refunded'
  const createdAt = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    11 + ticket * 3,
    seededNumber(seed, 10) % 60,
  ).toISOString()

  return {
    id: orderId,
    tableId: `TABLE-${String((seed % 8) + 1).padStart(2, '0')}`,
    customerName: `${firstNames[seed % firstNames.length]} ${lastNames[(seed >>> 4) % lastNames.length]}`,
    items,
    ...totals,
    discount,
    total,
    status: 'Served',
    paymentStatus,
    ...(paymentStatus === 'Refunded' ? { refundAmount: total } : {}),
    createdAt,
    statusHistory: [{ status: 'Served', at: createdAt }],
  }
}

export function createHistoricalSalesOrders(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12)
  const cursor = new Date(now.getFullYear() - 2, 0, 1, 12)
  const orders = []

  while (cursor < today) {
    for (let ticket = 0; ticket < 3; ticket += 1) {
      orders.push(makeHistoricalOrder(cursor, ticket))
    }
    cursor.setDate(cursor.getDate() + 1)
  }

  return orders
}

export const historicalSalesOrders = createHistoricalSalesOrders()
