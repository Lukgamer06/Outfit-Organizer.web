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
  const [repeatPassword, setRepeatPassword] = useState('')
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
    setRepeatPassword('')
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
      {mode !== 'reset' && (
        <div className="auth-page__brand" aria-hidden="true">
          <svg viewBox="0 0 48 48">
            <path d="M24 10c0-3 2.2-5 5-5 2.8 0 5 2.2 5 5 0 2.3-1.5 4.2-3.6 4.8" />
            <path d="M24 10c-2.8 0-5 2.2-5 5 0 1.8 1 3.4 2.5 4.2l-12 12.2c-1.2 1.2-.3 3.1 1.3 3.1h26.4c1.7 0 2.5-2 1.3-3.1l-12-12.2" />
          </svg>
        </div>
      )}
      {mode === 'reset' && (
        <Button
          className="auth-page__back"
          onClick={() => changeMode('login')}
          type="button"
        >
          ‹ Iniciar sesión
        </Button>
      )}
      {mode === 'reset' && (
        <div className="auth-page__reset-icon" aria-hidden="true">
          <svg viewBox="0 0 48 48">
            <circle cx="16" cy="24" r="7" />
            <path d="M23 24h17M34 24v7M29 24v4" />
          </svg>
        </div>
      )}
      <h1>{title}</h1>
      {mode === 'login' && (
        <p className="auth-page__intro">
          Organiza tu ropa, crea outfits y planifica tu semana según el clima.
        </p>
      )}
      {mode === 'register' && (
        <p className="auth-page__intro">
          Empieza a digitalizar tu armario. Funciona incluso sin conexión.
        </p>
      )}
      {mode === 'reset' && (
        <p className="auth-page__intro">
          Escribe tu correo y te enviaremos un enlace para crear una contraseña nueva.
        </p>
      )}
      {mode !== 'reset' && (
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
      )}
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
          {mode === 'register' && (
            <Input
              autoComplete="new-password"
              id="auth-repeat-password"
              label="Repetir"
              name="repeatPassword"
              disabled={isLoading}
              onChange={(event) => {
                setRepeatPassword(event.currentTarget.value)
                clearMessages()
              }}
              required
              type="password"
              value={repeatPassword}
            />
          )}
          {mode === 'register' && (
            <p className="auth-page__privacy-copy">
              Usaremos tu correo para iniciar sesión y recuperar tu cuenta.
            </p>
          )}
          {validationError && <p role="alert">{validationError}</p>}
          {error && <p role="alert">{error}</p>}
          {statusMessage && <p role="status">{statusMessage}</p>}
          <Button disabled={isLoading} type="submit">
            {isLoading ? <Spinner label={submitLabel} /> : submitLabel}
          </Button>
        </form>
      </section>
      {mode === 'login' && (
        <button
          className="auth-page__forgot"
          onClick={() => changeMode('reset')}
          type="button"
        >
          ¿Olvidaste tu contraseña?
        </button>
      )}
      {mode === 'login' && (
        <aside className="auth-page__offline">
          <span aria-hidden="true">☁</span>
          <p> Tus datos se guardan primero en tu dispositivo y se sincronizan cuando hay conexión.</p>
        </aside>
      )}
      {mode === 'register' && (
        <aside className="auth-page__private">
          <span aria-hidden="true">♙</span>
          <p>Cada persona solo ve su propio armario. Tus prendas y outfits son privados.</p>
        </aside>
      )}
      {mode === 'reset' && (
        <button
          className="auth-page__create"
          onClick={() => changeMode('register')}
          type="button"
        >
          ¿No tienes cuenta? Créala
        </button>
      )}
    </main>
  )
}
