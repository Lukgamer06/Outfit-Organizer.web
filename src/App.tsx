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
    {
      label: 'Armario',
      shortLabel: 'Armario',
      to: '/wardrobe',
      icon: 'wardrobe',
    },
    {
      label: 'Outfits',
      shortLabel: 'Outfits',
      to: '/outfits',
      icon: 'outfits',
    },
    {
      label: 'Generador',
      shortLabel: 'Generador',
      to: '/generator',
      icon: 'generator',
    },
    {
      label: 'Calendario',
      shortLabel: 'Calendario',
      to: '/calendar',
      icon: 'calendar',
    },
    {
      label: 'Ajustes',
      shortLabel: 'Ajustes',
      to: '/settings',
      icon: 'settings',
    },
  ]

  const NavigationIcon = ({ name }: { name: string }) => (
    <svg aria-hidden="true" height="26" viewBox="0 0 24 24" width="26">
      {name === 'wardrobe' && (
        <>
          <path d="M12 9.2V8a2.2 2.2 0 1 0-2.2-2.2" />
          <path d="M12 9.2 3.6 15.3a1.2 1.2 0 0 0 .7 2.2h15.4a1.2 1.2 0 0 0 .7-2.2L12 9.2Z" />
        </>
      )}
      {name === 'outfits' && (
        <>
          <rect height="7" rx="2" width="7" x="4" y="4" />
          <rect height="7" rx="2" width="7" x="13" y="4" />
          <rect height="7" rx="2" width="7" x="4" y="13" />
          <rect height="7" rx="2" width="7" x="13" y="13" />
        </>
      )}
      {name === 'generator' && (
        <>
          <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" />
          <path d="m19 16 .7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7L19 16Z" />
        </>
      )}
      {name === 'calendar' && (
        <>
          <rect height="14.5" rx="3" width="16" x="4" y="5.5" />
          <path d="M4 10h16M8.5 3.5v3M15.5 3.5v3" />
        </>
      )}
      {name === 'settings' && (
        <>
          <circle cx="12" cy="9" r="3.5" />
          <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
        </>
      )}
    </svg>
  )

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
                <NavigationIcon name={destination.icon} />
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
              <NavigationIcon name={destination.icon} />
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
