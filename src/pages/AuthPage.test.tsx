import { isValidElement } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Button, Input } from '@/components/common'

const reactMocks = vi.hoisted(() => {
  let cursor = 0
  const stateSlots: unknown[] = []

  return {
    useState: vi.fn((initial: unknown) => {
      const index = cursor++
      if (!(index in stateSlots)) {
        stateSlots[index] = initial
      }

      return [
        stateSlots[index],
        (value: unknown) => {
          stateSlots[index] = value
        },
      ]
    }),
    reset: () => {
      cursor = 0
      stateSlots.length = 0
    },
    beginRender: () => {
      cursor = 0
    },
  }
})

const authMocks = vi.hoisted(() => {
  const state = {
    isLoading: false,
    error: null as string | null,
    statusMessage: null as string | null,
    signUp: vi.fn(),
    signIn: vi.fn(),
    resetPassword: vi.fn(),
  }
  const useAuthStore = Object.assign(
    vi.fn(() => state),
    {
      setState: vi.fn((updates: Partial<typeof state>) =>
        Object.assign(state, updates),
      ),
    },
  )

  return { state, useAuthStore }
})

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return { ...actual, useState: reactMocks.useState }
})

vi.mock('@/services/supabase', () => ({
  supabase: { auth: { onAuthStateChange: vi.fn() } },
}))

vi.mock('@/stores/authStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/authStore')>()
  return { ...actual, useAuthStore: authMocks.useAuthStore }
})

import { AuthPage } from './AuthPage'

type TestElement = ReactElement<Record<string, unknown>>

const findElements = (
  node: ReactNode,
  predicate: (element: TestElement) => boolean,
): TestElement[] => {
  if (Array.isArray(node)) {
    return node.flatMap((child) => findElements(child, predicate))
  }
  if (!isValidElement(node)) return []

  const element = node as TestElement
  const children = element.props.children as ReactNode
  return [
    ...(predicate(element) ? [element] : []),
    ...findElements(children, predicate),
  ]
}

const renderPage = (): TestElement => {
  reactMocks.beginRender()
  return AuthPage() as TestElement
}

const changeField = (
  page: TestElement,
  name: string,
  value: string,
): TestElement => {
  const input = findElements(
    page,
    (element) => element.type === Input && element.props.name === name,
  )[0]
  const onChange = input.props.onChange as (event: {
    currentTarget: { value: string }
  }) => void
  onChange({ currentTarget: { value } })
  return renderPage()
}

const selectMode = (page: TestElement, mode: string): TestElement => {
  const tab = findElements(
    page,
    (element) =>
      element.type === Button && element.props.id === `auth-tab-${mode}`,
  )[0]
  const onClick = tab.props.onClick as () => void
  onClick()
  return renderPage()
}

const submitForm = async (page: TestElement): Promise<void> => {
  const form = findElements(page, (element) => element.type === 'form')[0]
  const onSubmit = form.props.onSubmit as (event: {
    preventDefault: () => void
  }) => Promise<void>
  await onSubmit({ preventDefault: vi.fn() })
}

describe('AuthPage', () => {
  beforeEach(() => {
    reactMocks.reset()
    authMocks.state.isLoading = false
    authMocks.state.error = null
    authMocks.state.statusMessage = null
    authMocks.state.signUp.mockReset().mockResolvedValue(undefined)
    authMocks.state.signIn.mockReset().mockResolvedValue(undefined)
    authMocks.state.resetPassword.mockReset().mockResolvedValue(undefined)
    authMocks.useAuthStore.setState.mockClear()
  })

  it('renders the login tab and calls signIn with entered credentials', async () => {
    let page = renderPage()
    expect(renderToStaticMarkup(page)).toContain('Digital Wardrobe')

    page = changeField(page, 'email', 'person@example.com')
    page = changeField(page, 'password', 'password123')
    await submitForm(page)

    expect(authMocks.state.signIn).toHaveBeenCalledWith(
      'person@example.com',
      'password123',
    )
  })

  it('validates registration credentials and displays duplicate-email errors', async () => {
    let page = selectMode(renderPage(), 'register')
    page = changeField(page, 'email', 'person@example.com')
    page = changeField(page, 'password', 'short')
    await submitForm(page)

    expect(renderToStaticMarkup(renderPage())).toContain(
      'Enter a valid email and a password of at least 8 characters.',
    )
    expect(authMocks.state.signUp).not.toHaveBeenCalled()

    page = changeField(renderPage(), 'password', 'long-enough-password')
    authMocks.state.signUp.mockImplementation(async () => {
      authMocks.state.error = 'Email already in use'
    })
    await submitForm(page)

    expect(authMocks.state.signUp).toHaveBeenCalledWith(
      'person@example.com',
      'long-enough-password',
    )
    expect(renderToStaticMarkup(renderPage())).toContain('Email already in use')
  })

  it('calls resetPassword and displays the confirmation message', async () => {
    let page = selectMode(renderPage(), 'reset')
    page = changeField(page, 'email', 'person@example.com')
    authMocks.state.resetPassword.mockImplementation(async () => {
      authMocks.state.statusMessage = 'Password reset link sent to your email.'
    })
    await submitForm(page)

    expect(authMocks.state.resetPassword).toHaveBeenCalledWith(
      'person@example.com',
    )
    expect(renderToStaticMarkup(renderPage())).toContain(
      'Password reset link sent to your email.',
    )
  })

  it('displays the invalid-login error from authStore', () => {
    authMocks.state.error = 'Invalid email or password'

    expect(renderToStaticMarkup(renderPage())).toContain(
      'Invalid email or password',
    )
  })
})
