import assert from 'node:assert/strict'
import test from 'node:test'
import { csvCell } from './csv.js'

test('quotes CSV values and escapes embedded quotes', () => {
  assert.equal(csvCell('Guest "One"'), '"Guest ""One"""')
  assert.equal(csvCell(null), '""')
})

test('neutralizes spreadsheet formulas after leading whitespace or control characters', () => {
  assert.equal(csvCell('=1+1'), '"\'=1+1"')
  assert.equal(csvCell('\t=1+1'), '"\'\t=1+1"')
  assert.equal(csvCell('\r\n@SUM(A1:A2)'), '"\'\r\n@SUM(A1:A2)"')
  assert.equal(csvCell('  +1'), '"\'  +1"')
})

test('preserves ordinary text and negative amounts safely', () => {
  assert.equal(csvCell('Royal Taste'), '"Royal Taste"')
  assert.equal(csvCell('-5'), '"\'-5"')
})
