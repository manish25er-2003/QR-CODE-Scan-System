const staffRoutes = {
  kitchen: ['/admin/orders', '/admin/messages', '/admin/kitchen', '/admin/tables'],
  reception: ['/admin/orders', '/admin/messages', '/admin/tables', '/admin/billing', '/admin/customers'],
}

export function canAccessStaffRoute(role, path) {
  if (role === 'admin') return path.startsWith('/admin/')

  const allowedRoutes = staffRoutes[role]
  return Boolean(allowedRoutes?.some((route) =>
    path === route || (route === '/admin/customers' && path.startsWith('/admin/customers/')),
  ))
}

export function getStaffHomePath(role) {
  if (role === 'kitchen') return '/admin/kitchen'
  if (role === 'reception') return '/admin/tables'
  return '/admin/dashboard'
}
