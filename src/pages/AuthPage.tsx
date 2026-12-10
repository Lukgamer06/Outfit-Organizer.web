import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button, Input, Spinner } from '@/components/common'
import { isValidCredentials, useAuthStore } from '@/stores/authStore'
import './AuthPage.css'

type AuthMode = 'register' | 'login' | 'reset'

const authModes: Array<{ id: AuthMode; label: string }> = [
  { id: 'register', label: 'Crear cuenta' },
  { id: 'login', label: 'Iniciar sesión' },
  { id: 'reset', label: 'Recuperar' },
]

const registrationValidationMessage =
  'Enter a valid email and a password of at least 8 characters.'

export const AuthPage = () => {
  const [mode, setMode] = useState<AuthMode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const { isLoading, error, statusMessage, signUp, signIn, resetPassword } =
    useAuthStore()

  const clearMessages = () => {
    setValidationError(null)
    useAuthStore.setState({ error: null, statusMessage: null })
  }

  const changeMode = (nextMode: AuthMode) => {
    setMode(nextMode)
    setEmail('')
    setPassword('')
    clearMessages()
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    clearMessages()

    if (mode === 'register') {
      if (!isValidCredentials(email, password)) {
        setValidationError(registrationValidationMessage)
        return
      }

      await signUp(email, password)
      return
    }

    if (mode === 'login') {
      await signIn(email, password)
      return
    }

    await resetPassword(email)
  }

  const title =
    mode === 'register'
      ? 'Crear cuenta'
      : mode === 'login'
        ? 'Digital Wardrobe'
        : 'Recuperar cuenta'

  const submitLabel =
    mode === 'register'
      ? 'Crear cuenta'
      : mode === 'login'
        ? 'Iniciar sesión'
        : 'Enviar enlace'

  return (
    <main className="auth-page">
      <div className="auth-page__brand" aria-hidden="true">
        W
      </div>
      <h1>{title}</h1>
      {mode === 'login' && (
        <p className="auth-page__intro">
          Organiza tu ropa, crea outfits y planifica tu semana según el clima.
        </p>
      )}
      <div aria-label="Account access" className="auth-tabs" role="tablist">
        {authModes.map(({ id, label }) => (
          <Button
            aria-controls="auth-panel"
            aria-selected={mode === id}
            id={`auth-tab-${id}`}
            key={id}
            onClick={() => changeMode(id)}
            role="tab"
            type="button"
          >
            {label}
          </Button>
        ))}
      </div>
      <section
        aria-labelledby={`auth-tab-${mode}`}
        className="auth-panel"
        id="auth-panel"
        role="tabpanel"
      >
        <form noValidate onSubmit={handleSubmit}>
          <Input
            autoComplete="email"
            id="auth-email"
            label="Correo"
            name="email"
            disabled={isLoading}
            onChange={(event) => {
              setEmail(event.currentTarget.value)
              clearMessages()
            }}
            required
            type="email"
            value={email}
          />
          {mode !== 'reset' && (
            <Input
              autoComplete={
                mode === 'register' ? 'new-password' : 'current-password'
              }
              id="auth-password"
              label="Contraseña"
              minLength={mode === 'register' ? 8 : undefined}
              name="password"
              disabled={isLoading}
              onChange={(event) => {
                setPassword(event.currentTarget.value)
                clearMessages()
              }}
              required
              type="password"
              value={password}
            />
          )}
          {validationError && <p role="alert">{validationError}</p>}
          {error && <p role="alert">{error}</p>}
          {statusMessage && <p role="status">{statusMessage}</p>}
          <Button disabled={isLoading} type="submit">
            {isLoading ? <Spinner label={submitLabel} /> : submitLabel}
          </Button>
        </form>
      </section>
    </main>
  )
}
