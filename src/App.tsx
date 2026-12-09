import { useEffect, useState } from 'react'
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  NavLink,
} from 'react-router-dom'
import { Spinner } from '@/components/common'
import { AuthPage } from '@/pages/AuthPage'
import { CalendarPage } from '@/pages/CalendarPage'
import { GeneratorPage } from '@/pages/GeneratorPage'
import { OutfitDetailPage } from '@/pages/OutfitDetailPage'
import { OutfitsPage } from '@/pages/OutfitsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { WardrobePage } from '@/pages/WardrobePage'
import { subscribeToAccountChanges } from '@/stores/accountDataReset'
import { useAuthStore } from '@/stores/authStore'

export const ProtectedLayout = () => {
  const session = useAuthStore((state) => state.session)

  if (!session) return <Navigate replace to="/auth" />

  const destinations = [
    { label: 'Wardrobe', shortLabel: 'Wardrobe', to: '/wardrobe', icon: 'W' },
    { label: 'Outfits', shortLabel: 'Outfits', to: '/outfits', icon: 'O' },
    { label: 'Generator', shortLabel: 'Generate', to: '/generator', icon: 'G' },
    { label: 'Calendar', shortLabel: 'Calendar', to: '/calendar', icon: 'C' },
    { label: 'Settings', shortLabel: 'Settings', to: '/settings', icon: 'S' },
  ]

  return (
    <div className="app-shell">
      <aside className="app-sidebar" aria-label="Main navigation">
        <NavLink className="app-brand" to="/wardrobe">
          <span className="app-brand__mark" aria-hidden="true">
            W
          </span>
          <span>
            <strong>Digital</strong>
            <small>Wardrobe</small>
          </span>
        </NavLink>
        <nav className="app-sidebar__nav">
          {destinations.map((destination) => (
            <NavLink
              className={({ isActive }) =>
                `app-nav-link${isActive ? ' app-nav-link--active' : ''}`
              }
              key={destination.to}
              to={destination.to}
            >
              <span className="app-nav-link__icon" aria-hidden="true">
                {destination.icon}
              </span>
              <span>{destination.label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="app-content">
        <Outlet key={session.user.id} />
      </div>

      <nav className="app-bottom-nav" aria-label="Main navigation">
        {destinations.map((destination) => (
          <NavLink
            className={({ isActive }) =>
              `app-bottom-link${isActive ? ' app-bottom-link--active' : ''}`
            }
            key={destination.to}
            to={destination.to}
          >
            <span className="app-bottom-link__icon" aria-hidden="true">
              {destination.icon}
            </span>
            <span>{destination.shortLabel}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

export const AppRoutes = () => (
  <Routes>
    <Route element={<AuthPage />} path="/auth" />
    <Route element={<ProtectedLayout />}>
      <Route element={<Navigate replace to="/wardrobe" />} path="/" />
      <Route element={<WardrobePage />} path="/wardrobe" />
      <Route element={<OutfitsPage />} path="/outfits" />
      <Route element={<OutfitDetailPage />} path="/outfits/:id" />
      <Route element={<CalendarPage />} path="/calendar" />
      <Route element={<GeneratorPage />} path="/generator" />
      <Route element={<SettingsPage />} path="/settings" />
    </Route>
  </Routes>
)

const SessionBootstrap = () => {
  const [isSessionLoaded, setSessionLoaded] = useState(false)

  useEffect(() => {
    let isMounted = true
    const unsubscribeFromAccountChanges = subscribeToAccountChanges()

    void useAuthStore
      .getState()
      .loadSession()
      .catch((cause: unknown) => {
        const error =
          cause instanceof Error ? cause.message : 'Unable to restore session.'
        useAuthStore.setState({ session: null, error })
      })
      .finally(() => {
        if (isMounted) setSessionLoaded(true)
      })

    return () => {
      isMounted = false
      unsubscribeFromAccountChanges()
    }
  }, [])

  if (!isSessionLoaded) return <Spinner label="Restoring session" />

  return <AppRoutes />
}

function App() {
  return (
    <BrowserRouter>
      <SessionBootstrap />
    </BrowserRouter>
  )
}

export default App
