import { useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  Bell,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  CircleDollarSign,
  FileText,
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Search,
  Settings,
  Table2,
  UsersRound,
} from 'lucide-react'
import { RestaurantLogo } from '../components/common.jsx'
import { useRestaurant } from '../context/RestaurantContext.jsx'
import { canAccessStaffRoute, getStaffHomePath } from '../utils/adminAccess.js'

const navigation = [
  { label: 'Overview', path: '/admin/dashboard', icon: LayoutDashboard },
  { label: 'Live orders', path: '/admin/orders', icon: ClipboardList, key: 'orders' },
  { label: 'Order messages', path: '/admin/messages', icon: MessageCircle },
  { label: 'Kitchen display', path: '/admin/kitchen', icon: Flame },
  { label: 'Tables', path: '/admin/tables', icon: Table2 },
  { label: 'Food menu', path: '/admin/menu', icon: ChefHat },
  { label: 'Customers', path: '/admin/customers', icon: UsersRound },
  { label: "Today's Sales", path: '/admin/reports', icon: CircleDollarSign },
  { label: 'Sales History & Analytics', path: '/admin/sales-history', icon: BarChart3 },
  { label: 'Billing & Invoices', path: '/admin/billing', icon: CreditCard },
  { label: 'Reports', path: '/admin/report-center', icon: FileText },
  { label: 'Settings', path: '/admin/settings', icon: Settings },
]

const pageNames = {
  '/admin/dashboard': 'Overview',
  '/admin/orders': 'Live orders',
  '/admin/messages': 'Order messages',
  '/admin/kitchen': 'Kitchen display',
  '/admin/tables': 'Tables',
  '/admin/menu': 'Food menu',
  '/admin/customers': 'Customers',
  '/admin/billing': 'Billing & Invoices',
  '/admin/reports': "Today's Sales",
  '/admin/sales-history': 'Sales History & Analytics',
  '/admin/report-center': 'Reports',
  '/admin/settings': 'Settings',
}

export default function AdminLayout() {
  const { isAdminAuthenticated, actions, orders, menu, tables, restaurantProfile, backend } = useRestaurant()
  const [collapsed, setCollapsed] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [signOutError, setSignOutError] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const staffRole = backend.staffRole
  const currentPageName = location.pathname.startsWith('/admin/customers/')
    ? 'Customer details'
    : pageNames[location.pathname] || 'Overview'
  const activeOrders = orders.filter((order) => !['Served', 'Cancelled'].includes(order.status)).length
  const query = searchQuery.trim().toLowerCase()
  const searchResults = query
    ? [
        ...orders.map((order) => ({
          label: `${order.id} · ${order.customerName}`,
          detail: `${order.tableId} · ${order.status}`,
          path: '/admin/orders',
          searchText: `${order.id} ${order.customerName} ${order.tableId}`,
        })),
        ...menu.map((dish) => ({
          label: dish.name,
          detail: `${dish.category} · ${dish.available ? 'Available' : 'Unavailable'}`,
          path: '/admin/menu',
          searchText: `${dish.name} ${dish.category}`,
        })),
        ...tables.map((table) => ({
          label: table.id,
          detail: `Table · ${table.capacity} seats`,
          path: '/admin/tables',
          searchText: table.id,
        })),
      ].filter((item) => item.searchText.toLowerCase().includes(query) && canAccessStaffRoute(staffRole, item.path)).slice(0, 6)
    : []
  const visibleNavigation = navigation.filter(({ path }) => canAccessStaffRoute(staffRole, path))

  if (!backend.configured || !isAdminAuthenticated || !staffRole) return <Navigate to="/admin/login" replace />
  if (!canAccessStaffRoute(staffRole, location.pathname)) {
    return <Navigate to={getStaffHomePath(staffRole)} replace />
  }

  async function signOut() {
    try {
      await actions.signOutStaff()
      navigate('/admin/login')
    } catch (error) {
      console.error('Could not sign out restaurant staff.', error)
      setSignOutError(error.message || 'Could not sign out. Please try again.')
    }
  }

  const sidebar = (
    <aside className={`admin-sidebar ${collapsed ? 'is-collapsed' : ''} ${drawerOpen ? 'is-open' : ''}`}>
      <Link to={getStaffHomePath(staffRole)} className="admin-brand">
        <RestaurantLogo />
        {!collapsed && <span><strong>{restaurantProfile.name}</strong><small>Restaurant console</small></span>}
      </Link>
      <div className="sidebar-label">{!collapsed && 'WORKSPACE'}</div>
      <nav className="admin-nav" aria-label="Admin navigation">
        {visibleNavigation.map(({ label, path, icon: Icon, key }) => (
          <NavLink
            key={path}
            to={path}
            title={collapsed ? label : undefined}
            className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
            onClick={() => setDrawerOpen(false)}
          >
            <Icon size={19} strokeWidth={1.8} />
            {!collapsed && <span>{label}</span>}
            {!collapsed && key === 'orders' && activeOrders > 0 && <b>{activeOrders}</b>}
          </NavLink>
        ))}
      </nav>
      {!collapsed && (
        <div className="sidebar-help">
          <span className="help-dot" />
          <div><strong>{backend.configured ? (backend.online ? 'Shared service connected' : 'Offline') : 'Local demo workspace'}</strong><small>{backend.configured ? backend.staffRole || 'Restaurant staff' : 'This browser only'}</small></div>
        </div>
      )}
      <button className="sidebar-logout" type="button" onClick={signOut} title="Sign out">
        <LogOut size={18} /> {!collapsed && <span>Sign out</span>}
      </button>
      <button className="collapse-toggle" type="button" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
        {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
      </button>
    </aside>
  )

  return (
    <div className={`admin-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      {drawerOpen && <button className="drawer-scrim" type="button" aria-label="Close navigation" onClick={() => setDrawerOpen(false)} />}
      {sidebar}
      <div className="admin-workspace">
        <header className="admin-topbar">
          <button className="icon-button mobile-menu-button" type="button" aria-label="Open navigation" onClick={() => setDrawerOpen(true)}>
            <Menu size={21} />
          </button>
          <div className="admin-breadcrumb">
            <RestaurantLogo className="admin-topbar-logo" />
            <span className="admin-breadcrumb-brand">{restaurantProfile.name}</span>
            <ChevronRight size={15} />
            <strong>{currentPageName}</strong>
          </div>
          <div className="admin-global-search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search orders, dishes, tables…"
              aria-label="Search orders, dishes and tables"
              aria-expanded={Boolean(query)}
              aria-controls="admin-search-results"
            />
            {query && (
              <div className="admin-search-results" id="admin-search-results" role="listbox" aria-label="Search results">
                {searchResults.length ? searchResults.map((item) => (
                  <button
                    type="button"
                    role="option"
                    key={`${item.path}-${item.label}`}
                    onClick={() => {
                      navigate(item.path)
                      setSearchQuery('')
                    }}
                  >
                    <span><strong>{item.label}</strong><small>{item.detail}</small></span>
                    <ChevronRight size={16} />
                  </button>
                )) : <p>No matching orders, dishes, or tables.</p>}
              </div>
            )}
          </div>
          <div className="admin-topbar-right">
            <Link className="icon-button admin-notification-button" to="/admin/orders" aria-label={`${activeOrders} active order notifications`}>
              <Bell size={19} />
              {activeOrders > 0 && <span>{activeOrders}</span>}
            </Link>
            {staffRole === 'admin' && (
              <Link className="icon-button admin-settings-button" to="/admin/settings" aria-label="Settings">
                <Settings size={19} />
              </Link>
            )}
            <div className="admin-user-avatar">AM</div>
            <div className="admin-user-name"><strong>{backend.configured ? 'Staff account' : 'Alex Morgan'}</strong><small>{backend.configured ? backend.staffRole || 'Restaurant staff' : 'Demo admin'}</small></div>
          </div>
          <button className="icon-button mobile-logout" type="button" aria-label="Sign out" onClick={signOut}><LogOut size={18} /></button>
        </header>
        <main className="admin-content">{signOutError && <p className="form-error" role="alert">{signOutError}</p>}{backend.error && <p className="backend-notice backend-notice-error" role="alert">{backend.error}</p>}<Outlet /></main>
      </div>
    </div>
  )
}
