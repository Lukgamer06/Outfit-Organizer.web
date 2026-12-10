import { isValidElement } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Navigate, Route } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const authMocks = vi.hoisted(() => {
  const state = {
    session: null as { user: { id: string } } | null,
    isLoading: false,
    error: null as string | null,
    statusMessage: null as string | null,
    signUp: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
    resetPassword: vi.fn(),
    loadSession: vi.fn(async () => {}),
  }
  const useAuthStore = Object.assign(
    vi.fn((selector?: (value: typeof state) => unknown) =>
      selector ? selector(state) : state,
    ),
    {
      getState: vi.fn(() => state),
      setState: vi.fn((updates: Partial<typeof state>) =>
        Object.assign(state, updates),
      ),
    },
  )

  return { state, useAuthStore }
})

vi.mock('@/stores/authStore', () => ({
  useAuthStore: authMocks.useAuthStore,
}))

vi.mock('@/pages/WardrobePage', () => ({
  WardrobePage: () => (
    <main>
      <h1>Wardrobe</h1>
    </main>
  ),
}))

vi.mock('@/pages/OutfitDetailPage', () => ({
  OutfitDetailPage: () => (
    <main>
      <h1>Outfit details</h1>
    </main>
  ),
}))

vi.mock('@/pages/CalendarPage', () => ({
  CalendarPage: () => (
    <main>
      <h1>Calendar</h1>
    </main>
  ),
}))

vi.mock('@/pages/GeneratorPage', () => ({
  GeneratorPage: () => (
    <main>
      <h1>Generator</h1>
    </main>
  ),
}))

import { AppRoutes, ProtectedLayout } from './App'

const collectRoutes = (
  node: ReactNode,
): Array<ReactElement<{ path?: string; element?: ReactNode }>> => {
  if (Array.isArray(node)) return node.flatMap(collectRoutes)
  if (!isValidElement(node)) return []

  const element = node as ReactElement<{
    path?: string
    element?: ReactNode
    children?: ReactNode
  }>
  const children = collectRoutes(element.props.children)

  return element.type === Route ? [element, ...children] : children
}

describe('App routing', () => {
  beforeEach(() => {
    authMocks.state.session = { user: { id: 'user-1' } }
    authMocks.state.isLoading = false
    authMocks.state.error = null
    authMocks.state.statusMessage = null
    authMocks.useAuthStore.mockClear()
  })

  it('declares every documented route and redirects the root to the wardrobe', () => {
    const routes = collectRoutes(AppRoutes())
    const routePaths = routes
      .map((route) => route.props.path)
      .filter((path): path is string => path !== undefined)

    expect(routePaths).toEqual([
      '/auth',
      '/',
      '/wardrobe',
      '/outfits',
      '/outfits/:id',
      '/calendar',
      '/generator',
      '/settings',
    ])

    const rootRoute = routes.find((route) => route.props.path === '/')
    expect(isValidElement(rootRoute?.props.element)).toBe(true)
    expect(rootRoute?.props.element).toMatchObject({
      type: Navigate,
      props: { to: '/wardrobe', replace: true },
    })
  })

  it.each([
    ['/wardrobe', 'Wardrobe'],
    ['/outfits', 'Outfits'],
    ['/outfits/outfit-1', 'Outfit details'],
    ['/calendar', 'Calendar'],
    ['/generator', 'Generator'],
    ['/settings', 'Ajustes'],
  ])('renders the protected route at %s', (path, title) => {
    const markup = renderToStaticMarkup(
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>,
    )

    expect(markup).toContain(`<h1>${title}</h1>`)
  })

  it('redirects protected routes to auth when the session is missing', () => {
    authMocks.state.session = null

    const element = ProtectedLayout()

    expect(isValidElement(element)).toBe(true)
    expect(element).toMatchObject({
      type: Navigate,
      props: { to: '/auth', replace: true },
    })
  })

  it('renders the authentication page at /auth', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/auth']}>
        <AppRoutes />
      </MemoryRouter>,
    )

    expect(markup).toContain('Digital Wardrobe')
  })
})
