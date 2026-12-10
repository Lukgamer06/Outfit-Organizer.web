import { Button } from '@/components/common'
import { PreferencesForm } from '@/components/generator/PreferencesForm'
import { useAuthStore } from '@/stores/authStore'
import { db } from '@/db/dexie'
import { syncService } from '@/services/syncService'
import { useCallback, useEffect, useState } from 'react'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import './SettingsPage.css'

export const SettingsPage = () => {
  const isLoading = useAuthStore((state) => state.isLoading)
  const signOut = useAuthStore((state) => state.signOut)
  const session = useAuthStore((state) => state.session)
  const [pendingCount, setPendingCount] = useState(0)
  const [isSyncing, setSyncing] = useState(false)
  const isOnline = useOnlineStatus()

  const refreshPendingCount = useCallback(async () => {
    const userId = session?.user.id
    if (!userId) return
    const [items, outfits, assignments, feedback, preferences, pendingDeletes] =
      await Promise.all([
        db.items.where('syncStatus').equals('pending').toArray(),
        db.outfits.where('syncStatus').equals('pending').toArray(),
        db.assignments.where('syncStatus').equals('pending').toArray(),
        db.outfitFeedback.where('syncStatus').equals('pending').toArray(),
        db.preferences.filter((profile) => profile.syncStatus === 'pending').toArray(),
        db.pendingDeletes.toArray(),
      ])
    setPendingCount(
      items.filter((row) => row.userId === userId).length +
        outfits.filter((row) => row.userId === userId).length +
        assignments.filter((row) => row.userId === userId).length +
        feedback.filter((row) => row.userId === userId).length +
        preferences.filter((row) => row.userId === userId).length +
        pendingDeletes.length,
    )
  }, [session?.user.id])

  useEffect(() => {
    void refreshPendingCount()
  }, [refreshPendingCount])

  const handleSync = async () => {
    setSyncing(true)
    try {
      await syncService.flushPending()
      await refreshPendingCount()
    } finally {
      setSyncing(false)
    }
  }

  return (
    <main className="settings-page">
      <header className="settings-page__header">
        <h1>Ajustes</h1>
      </header>

      <section className="settings-page__account">
        <div className="settings-page__avatar" aria-hidden="true">
          {session?.user.email?.charAt(0).toUpperCase() ?? 'N'}
        </div>
        <div>
          <h2>Mi cuenta</h2>
          <p>{session?.user.email}</p>
        </div>
      </section>

      <section className="settings-page__sync">
        <h2>Sincronización</h2>
        <div className="settings-page__sync-status">
          <span aria-hidden="true">↻</span>
          <div>
            <strong>{pendingCount} cambios pendientes</strong>
            <p>
              {isOnline
                ? pendingCount > 0
                  ? 'Listos para sincronizar'
                  : 'Todos los cambios están sincronizados'
                : 'Se enviarán cuando haya conexión'}
            </p>
          </div>
        </div>
        <button
          disabled={isSyncing || !isOnline}
          onClick={() => void handleSync()}
          type="button"
        >
          {isSyncing ? 'Sincronizando…' : 'Sincronizar ahora'}
        </button>
      </section>

      <section className="settings-page__preferences">
        <h2>Colores preferidos</h2>
        <PreferencesForm />
      </section>

      <section className="settings-page__section">
        <h2 className="settings-page__section-title">Cuenta</h2>
        <Button
          className="settings-page__sign-out"
          disabled={isLoading}
          onClick={() => void signOut()}
        >
          Cerrar sesión
        </Button>
      </section>
    </main>
  )
}
