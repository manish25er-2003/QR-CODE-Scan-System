import { Component, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { RestaurantProvider } from './context/RestaurantContext.jsx'
import { ToastProvider } from './components/common.jsx'
import './index.css'
import './App.css'
import App from './App.jsx'

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error, info) {
    console.error('The application encountered a rendering error.', error, info.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="app-error-page" role="alert">
          <h1>We’re having trouble loading this page.</h1>
          <p>Please retry or return to the restaurant home page.</p>
          <div>
            <button className="button button-primary" type="button" onClick={() => window.location.reload()}>Retry</button>
            <a className="button button-secondary" href="/">Return home</a>
          </div>
        </main>
      )
    }

    return this.props.children
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary>
      <BrowserRouter>
        <ToastProvider>
          <RestaurantProvider>
            <App />
          </RestaurantProvider>
        </ToastProvider>
      </BrowserRouter>
    </AppErrorBoundary>
  </StrictMode>,
)
