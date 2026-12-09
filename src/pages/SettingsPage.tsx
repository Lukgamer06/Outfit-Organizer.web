import { Button } from '@/components/common'
import { PreferencesForm } from '@/components/generator/PreferencesForm'
import { useAuthStore } from '@/stores/authStore'
import './SettingsPage.css'

export const SettingsPage = () => {
  const isLoading = useAuthStore((state) => state.isLoading)
  const signOut = useAuthStore((state) => state.signOut)

  return (
    <main className="settings-page">
      <header className="settings-page__header">
        <h1>Settings</h1>
      </header>

      <section className="settings-page__section">
        <h2 className="settings-page__section-title">Preference Profile</h2>
        <PreferencesForm />
      </section>

      <section className="settings-page__section">
        <h2 className="settings-page__section-title">Account</h2>
        <Button
          className="settings-page__sign-out"
          disabled={isLoading}
          onClick={() => void signOut()}
        >
          Sign out
        </Button>
      </section>
    </main>
  )
}
