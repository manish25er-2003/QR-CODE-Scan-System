import assert from 'node:assert/strict'
import test from 'node:test'
import { canAccessStaffRoute, getStaffHomePath } from './adminAccess.js'

test('admins can access all admin routes', () => {
  assert.equal(canAccessStaffRoute('admin', '/admin/dashboard'), true)
  assert.equal(canAccessStaffRoute('admin', '/admin/settings'), true)
})

test('kitchen staff are limited to operational routes', () => {
  assert.equal(canAccessStaffRoute('kitchen', '/admin/kitchen'), true)
  assert.equal(canAccessStaffRoute('kitchen', '/admin/dashboard'), false)
  assert.equal(canAccessStaffRoute('kitchen', '/admin/customers'), false)
  assert.equal(getStaffHomePath('kitchen'), '/admin/kitchen')
})

test('reception can use reception routes but not admin-only pages', () => {
  assert.equal(canAccessStaffRoute('reception', '/admin/customers'), true)
  assert.equal(canAccessStaffRoute('reception', '/admin/customers/customer-1'), true)
  assert.equal(canAccessStaffRoute('reception', '/admin/dashboard'), false)
  assert.equal(canAccessStaffRoute('reception', '/admin/menu'), false)
  assert.equal(getStaffHomePath('reception'), '/admin/tables')
})

test('unknown roles cannot access admin routes', () => {
  assert.equal(canAccessStaffRoute(null, '/admin/dashboard'), false)
  assert.equal(canAccessStaffRoute('customer', '/admin/orders'), false)
})
