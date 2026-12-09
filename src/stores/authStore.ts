import { create } from 'zustand'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/services/supabase'

interface AuthState {
  session: Session | null
  isLoading: boolean
  error: string | null
  statusMessage: string | null
  signUp(email: string, password: string): Promise<void>
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  resetPassword(email: string): Promise<void>
  loadSession(): Promise<void>
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isValidCredentials(email: string, password: string): boolean {
  return emailPattern.test(email.trim()) && password.length >= 8
}

const redirectTo = (path: string): void => {
  if (typeof window !== 'undefined' && window.location.pathname !== path) {
    window.location.assign(path)
  }
}

const registrationErrorMessage = (message: string): string =>
  /already registered|already in use|already exists/i.test(message)
    ? 'Email already in use'
    : message

const loginErrorMessage = (message: string): string =>
  /invalid login credentials|invalid credentials/i.test(message)
    ? 'Invalid email or password'
    : message

export const useAuthStore = create<AuthState>()((set, get) => {
  supabase.auth.onAuthStateChange((event, session) => {
    const previousSession = get().session
    set({ session })

    if (event === 'SIGNED_OUT' && previousSession !== null) {
      redirectTo('/auth')
    }
  })

  return {
    session: null,
    isLoading: false,
    error: null,
    statusMessage: null,

    async signUp(email, password) {
      const normalizedEmail = email.trim()
      if (!isValidCredentials(normalizedEmail, password)) {
        set({
          error: 'Enter a valid email and a password of at least 8 characters.',
          statusMessage: null,
        })
        return
      }

      set({ isLoading: true, error: null, statusMessage: null })
      try {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
        })

        if (error) {
          set({ error: registrationErrorMessage(error.message) })
          return
        }

        if (!data.user || !data.session) {
          set({
            error:
              'Registration did not issue an authenticated session. Check the Supabase email-confirmation settings.',
          })
          return
        }

        const { error: profileError } = await supabase
          .from('preference_profiles')
          .insert({ user_id: data.user.id })

        if (profileError) {
          const { error: signOutError } = await supabase.auth.signOut()
          set({
            session: null,
            error: signOutError
              ? `${profileError.message}; sign-out failed: ${signOutError.message}`
              : profileError.message,
          })
          return
        }

        set({ session: data.session, error: null })
        redirectTo('/wardrobe')
      } finally {
        set({ isLoading: false })
      }
    },

    async signIn(email, password) {
      const normalizedEmail = email.trim()
      if (!isValidCredentials(normalizedEmail, password)) {
        set({
          session: null,
          error: 'Invalid email or password',
          statusMessage: null,
        })
        return
      }

      set({ isLoading: true, error: null, statusMessage: null })
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        })

        if (error) {
          set({
            session: null,
            error: loginErrorMessage(error.message),
          })
          return
        }

        if (!data.session) {
          set({
            session: null,
            error: 'Login did not return an authenticated session.',
          })
          return
        }

        set({ session: data.session, error: null })
        redirectTo('/wardrobe')
      } finally {
        set({ isLoading: false })
      }
    },

    async signOut() {
      set({ isLoading: true, error: null, statusMessage: null })
      try {
        const { error } = await supabase.auth.signOut()
        if (error) {
          set({ error: error.message })
          return
        }

        set({ session: null })
        redirectTo('/auth')
      } finally {
        set({ isLoading: false })
      }
    },

    async resetPassword(email) {
      const normalizedEmail = email.trim()
      if (!emailPattern.test(normalizedEmail)) {
        set({
          error: 'Enter a valid email address.',
          statusMessage: null,
        })
        return
      }

      set({ isLoading: true, error: null, statusMessage: null })
      try {
        const { error } =
          await supabase.auth.resetPasswordForEmail(normalizedEmail)

        if (error) {
          set({ error: error.message })
          return
        }

        set({
          statusMessage: 'Password reset link sent to your email.',
          error: null,
        })
      } finally {
        set({ isLoading: false })
      }
    },

    async loadSession() {
      set({ isLoading: true, error: null })
      try {
        const { data, error } = await supabase.auth.getSession()
        if (error) {
          set({ session: null, error: error.message })
          redirectTo('/auth')
          return
        }

        set({ session: data.session })
        if (!data.session) {
          redirectTo('/auth')
        }
      } finally {
        set({ isLoading: false })
      }
    },
  }
})
