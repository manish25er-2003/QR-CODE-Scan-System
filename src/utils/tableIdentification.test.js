import assert from 'node:assert/strict'
import test from 'node:test'
import {
  findActiveTable,
  findTableRecord,
  parseTableQrValue,
} from './tableIdentification.js'

const tables = [
  { id: 'TABLE-01' },
  { id: 'TABLE-02', active: false },
  { id: 'TABLE-03', availability: 'unavailable' },
  { id: 'TABLE-04', occupied: true },
  { id: 'TABLE-05', status: 'Disabled' },
  { id: 'TABLE-06', status: 'reserved' },
  { id: 'TABLE-07', status: 'cleaning' },
]

test('parses the existing web and native QR URL formats', () => {
  assert.equal(parseTableQrValue('https://restaurant.example/?table=TABLE-01'), 'TABLE-01')
  assert.equal(parseTableQrValue('tableandthyme:///?table=TABLE-04'), 'TABLE-04')
})

test('accepts a literal printed table ID without guessing numeric shorthand', () => {
  assert.equal(parseTableQrValue(' table-01 '), 'TABLE-01')
  assert.equal(parseTableQrValue('1'), '1')
  assert.equal(findActiveTable(tables, 'table-01')?.id, 'TABLE-01')
  assert.equal(findActiveTable(tables, '1'), null)
})

test('rejects unknown and explicitly inactive tables but permits occupied tables', () => {
  assert.equal(findActiveTable(tables, 'TABLE-99'), null)
  assert.equal(findActiveTable(tables, 'TABLE-02'), null)
  assert.equal(findActiveTable(tables, 'TABLE-03'), null)
  assert.equal(findActiveTable(tables, 'TABLE-04')?.id, 'TABLE-04')
  assert.equal(findActiveTable(tables, 'TABLE-06')?.id, 'TABLE-06')
  assert.equal(findActiveTable(tables, 'TABLE-07'), null)
  assert.equal(findActiveTable(tables, 'TABLE-05'), null)
  assert.equal(findTableRecord(tables, 'TABLE-02')?.id, 'TABLE-02')
})

test('rejects QR values without a table ID or with unsupported URL schemes', () => {
  assert.equal(parseTableQrValue('https://restaurant.example/menu'), '')
  assert.equal(parseTableQrValue('javascript:alert(1)'), '')
  assert.equal(parseTableQrValue(''), '')
})
