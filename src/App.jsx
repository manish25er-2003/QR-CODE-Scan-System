import { lazy, Suspense, useEffect, useRef } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { App as NativeApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import CustomerLayout from './layouts/CustomerLayout.jsx'
import AdminLayout from './layouts/AdminLayout.jsx'
import {
  BillPage,
  CartPage,
  CustomerOrdersPage,
  HomePage,
  MenuPage,
  OrderTrackingPage,
  ReservationPage,
} from './pages/CustomerPages.jsx'
import { RestaurantLogo } from './components/common.jsx'

const AdminLoginPage = lazy(() => import('./pages/AdminManagement.jsx').then((module) => ({ default: module.AdminLoginPage })))
const AdminBillingPage = lazy(() => import('./pages/AdminManagement.jsx').then((module) => ({ default: module.AdminBillingPage })))
const AdminCustomersPage = lazy(() => import('./pages/AdminManagement.jsx').then((module) => ({ default: module.AdminCustomersPage })))
const AdminCustomerDetailPage = lazy(() => import('./pages/AdminManagement.jsx').then((module) => ({ default: module.AdminCustomerDetailPage })))
const AdminMenuPage = lazy(() => import('./pages/AdminManagement.jsx').then((module) => ({ default: module.AdminMenuPage })))
const AdminReportsPage = lazy(() => import('./pages/AdminManagement.jsx').then((module) => ({ default: module.AdminReportsPage })))
const AdminReportsCenterPage = lazy(() => import('./pages/AdminManagement.jsx').then((module) => ({ default: module.AdminReportsCenterPage })))
const AdminSettingsPage = lazy(() => import('./pages/AdminManagement.jsx').then((module) => ({ default: module.AdminSettingsPage })))
const AdminSalesHistoryPage = lazy(() => import('./pages/AdminSalesHistory.jsx'))
const AdminDashboardPage = lazy(() => import('./pages/AdminOverview.jsx').then((module) => ({ default: module.AdminDashboardPage })))
const AdminOrdersPage = lazy(() => import('./pages/AdminOverview.jsx').then((module) => ({ default: module.AdminOrdersPage })))
const AdminKitchenPage = lazy(() => import('./pages/AdminOverview.jsx').then((module) => ({ default: module.AdminKitchenPage })))
const AdminTablesPage = lazy(() => import('./pages/AdminOverview.jsx').then((module) => ({ default: module.AdminTablesPage })))
const AdminMessagesPage = lazy(() => import('./pages/AdminMessages.jsx'))

function AdminPageFallback() {
  return <div className="route-loading"><span className="loading-indicator" />Opening your workspace…</div>
}

function NotFoundPage() {
  return (
    <div className="not-found-page">
      <RestaurantLogo className="brand-mark-large" />
      <span className="eyebrow">A LITTLE OFF THE MENU</span>
      <h1>We can’t find that page.</h1>
      <p>Let’s get you back to something good.</p>
      <Link className="button button-primary" to="/">Back to the restaurant</Link>
    </div>
  )
}

function getAppRoute(urlValue) {
  let url

  try {
    url = new URL(urlValue)
  } catch (error) {
    console.error('Could not parse an app link.', error)
    return null
  }

  if (url.protocol === 'tableandthyme:') {
    const table = url.searchParams.get('table') || ''
    const query = new URLSearchParams()
    if (table) query.set('table', table)
    return query.size ? `/?${query.toString()}` : '/'
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  return `${url.pathname}${url.search}${url.hash}`
}

function NativeAppBridge() {
  const navigate = useNavigate()
  const location = useLocation()
  const locationRef = useRef(location)
  locationRef.current = location

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined

    let disposed = false
    const listeners = []
    const listen = async (eventName, callback) => {
      try {
        const handle = await NativeApp.addListener(eventName, callback)
        if (disposed) await handle.remove()
        else listeners.push(handle)
      } catch (error) {
        console.error(`Could not register the native ${eventName} handler.`, error)
      }
    }

    const openAppUrl = (value) => {
      const route = getAppRoute(value)
      if (route) navigate(route, { replace: true })
    }

    void listen('appUrlOpen', ({ url }) => openAppUrl(url))
    void listen('backButton', () => {
      if (document.querySelector('[role="dialog"]')) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        return
      }
      if ((window.history.state?.idx ?? 0) > 0) {
        navigate(-1)
        return
      }
      if (locationRef.current.pathname !== '/') {
        navigate('/', { replace: true })
        return
      }
      void NativeApp.exitApp().catch((error) => console.error('Could not close the Android app.', error))
    })

    void NativeApp.getLaunchUrl()
      .then((launch) => {
        if (!disposed && launch?.url) openAppUrl(launch.url)
      })
      .catch((error) => console.error('Could not read the Android launch URL.', error))

    void StatusBar.setBackgroundColor({ color: '#EAF8EE' })
      .catch((error) => console.error('Could not apply the branded status bar color.', error))
    void StatusBar.setStyle({ style: Style.Dark })
      .catch((error) => console.error('Could not apply the status bar icon style.', error))
    void SplashScreen.hide()
      .catch((error) => console.error('Could not hide the Android splash screen.', error))

    return () => {
      disposed = true
      listeners.forEach((listener) => {
        void listener.remove().catch((error) => console.error('Could not remove a native app listener.', error))
      })
    }
  }, [navigate])

  return null
}

export default function App() {
  return (
    <>
      <NativeAppBridge />
      <Routes>
        <Route element={<CustomerLayout />}>
          <Route index element={<HomePage />} />
          <Route path="menu" element={<MenuPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="orders" element={<CustomerOrdersPage />} />
          <Route path="reservations" element={<ReservationPage />} />
          <Route path="order-tracking" element={<OrderTrackingPage />} />
          <Route path="bill/:orderId" element={<BillPage />} />
        </Route>
        <Route path="admin/login" element={<Suspense fallback={<AdminPageFallback />}><AdminLoginPage /></Suspense>} />
        <Route path="admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<Suspense fallback={<AdminPageFallback />}><AdminDashboardPage /></Suspense>} />
          <Route path="orders" element={<Suspense fallback={<AdminPageFallback />}><AdminOrdersPage /></Suspense>} />
          <Route path="messages" element={<Suspense fallback={<AdminPageFallback />}><AdminMessagesPage /></Suspense>} />
          <Route path="kitchen" element={<Suspense fallback={<AdminPageFallback />}><AdminKitchenPage /></Suspense>} />
          <Route path="tables" element={<Suspense fallback={<AdminPageFallback />}><AdminTablesPage /></Suspense>} />
          <Route path="menu" element={<Suspense fallback={<AdminPageFallback />}><AdminMenuPage /></Suspense>} />
          <Route path="customers" element={<Suspense fallback={<AdminPageFallback />}><AdminCustomersPage /></Suspense>} />
          <Route path="customers/:customerId" element={<Suspense fallback={<AdminPageFallback />}><AdminCustomerDetailPage /></Suspense>} />
          <Route path="billing" element={<Suspense fallback={<AdminPageFallback />}><AdminBillingPage /></Suspense>} />
          <Route path="reports" element={<Suspense fallback={<AdminPageFallback />}><AdminReportsPage /></Suspense>} />
          <Route path="report-center" element={<Suspense fallback={<AdminPageFallback />}><AdminReportsCenterPage /></Suspense>} />
          <Route path="sales-history" element={<Suspense fallback={<AdminPageFallback />}><AdminSalesHistoryPage /></Suspense>} />
          <Route path="settings" element={<Suspense fallback={<AdminPageFallback />}><AdminSettingsPage /></Suspense>} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  )
}
