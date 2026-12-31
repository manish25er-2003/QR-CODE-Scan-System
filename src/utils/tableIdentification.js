export function findTableRecord(tables, tableId) {
  const normalizedId = String(tableId ?? '').trim().toUpperCase()
  if (!normalizedId || !Array.isArray(tables)) return null

  return tables.find((table) =>
    typeof table?.id === 'string' && table.id.trim().toUpperCase() === normalizedId,
  ) ?? null
}

export function isTableActive(table) {
  const availability = typeof table?.availability === 'string'
    ? table.availability.trim().toLowerCase()
    : ''
  const status = typeof table?.status === 'string' ? table.status.trim().toLowerCase() : ''

  return Boolean(table)
    && table.active !== false
    && table.isActive !== false
    && table.enabled !== false
    && table.disabled !== true
    && table.isDisabled !== true
    && availability !== 'disabled'
    && availability !== 'unavailable'
    && status !== 'disabled'
    && status !== 'unavailable'
    && status !== 'cleaning'
}

export function findActiveTable(tables, tableId) {
  const table = findTableRecord(tables, tableId)
  return isTableActive(table) ? table : null
}

export function parseTableQrValue(value) {
  const contents = String(value ?? '').trim()
  if (!contents) return ''
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(contents)) return contents.toUpperCase()

  let url
  try {
    url = new URL(contents, 'https://tableandthyme.invalid')
  } catch {
    return ''
  }

  if (!['http:', 'https:', 'tableandthyme:'].includes(url.protocol)) return ''
  return url.searchParams.get('table')?.trim().toUpperCase() || ''
}
