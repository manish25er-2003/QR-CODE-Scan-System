import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { RestaurantProvider } from './context/RestaurantContext.jsx'
import { ToastProvider } from './components/common.jsx'
import './index.css'
import './App.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <RestaurantProvider>
          <App />
        </RestaurantProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
)
