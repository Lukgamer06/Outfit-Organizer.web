import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { isValidCredentials, useAuthStore } from './authStore'

const authMocks = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
  signInWithPassword: vi.fn(async () => ({
    data: { session: null, user: null },
    error: { message: 'Invalid login credentials' },
  })),
  from: vi.fn(),
}))

vi.mock('@/services/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: authMocks.onAuthStateChange,
      signInWithPassword: authMocks.signInWithPassword,
    },
    from: authMocks.from,
  },
}))

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const emailArbitrary = fc.oneof(
  fc.emailAddress(),
  fc.constantFrom(
    '',
    'user',
    'user@host',
    '@host.com',
    'user@.com',
    'user name@example.com',
  ),
)

const passwordArbitrary = fc.oneof(
  fc.string({ maxLength: 24 }),
  fc.constantFrom('1234567', '12345678'),
)

const credentialPairsArbitrary = fc.record({
  email: fc.string({ maxLength: 100 }),
  password: fc.string({ maxLength: 100 }),
})

describe('Feature: digital-wardrobe-pwa', () => {
  it('Property 1: Credential Validation Consistency — Validates: Requirements 1.1', () => {
    fc.assert(
      fc.property(emailArbitrary, passwordArbitrary, (email, password) => {
        const expected = emailPattern.test(email.trim()) && password.length >= 8

        expect(isValidCredentials(email, password)).toBe(expected)
      }),
      { numRuns: 100 },
    )
  })

  it('Property 2: Invalid Credentials Never Grant Access — Validates: Requirements 1.5', async () => {
    await fc.assert(
      fc.asyncProperty(
        credentialPairsArbitrary,
        async ({ email, password }) => {
          useAuthStore.setState({
            session: null,
            isLoading: false,
            error: null,
            statusMessage: null,
          })
          authMocks.signInWithPassword.mockClear()
          authMocks.from.mockClear()

          await useAuthStore.getState().signIn(email, password)

          expect(useAuthStore.getState().session).toBeNull()
          expect(useAuthStore.getState().error).toBe(
            'Invalid email or password',
          )
          expect(useAuthStore.getState().isLoading).toBe(false)
          expect(authMocks.from).not.toHaveBeenCalled()
        },
      ),
      { numRuns: 100 },
    )
  })
})
