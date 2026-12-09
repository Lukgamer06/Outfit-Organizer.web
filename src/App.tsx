import { useEffect, useState } from 'react'
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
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

  return session ? (
    <Outlet key={session.user.id} />
  ) : (
    <Navigate replace to="/auth" />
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
