export function roundCurrency(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100
}

export function calculateOrderTotals(subtotal) {
  const roundedSubtotal = roundCurrency(subtotal)
  const tax = roundCurrency(roundedSubtotal * 0.08)
  const serviceCharge = roundCurrency(roundedSubtotal * 0.05)

  return {
    subtotal: roundedSubtotal,
    tax,
    serviceCharge,
    total: roundCurrency(roundedSubtotal + tax + serviceCharge),
  }
}
