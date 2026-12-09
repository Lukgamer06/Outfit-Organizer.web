import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { Badge, Button, Input, Modal, Spinner } from './index'

describe('common UI components', () => {
  it('renders a button with native attributes and a safe default type', () => {
    const markup = renderToStaticMarkup(
      <Button disabled className="custom">
        Save
      </Button>,
    )

    expect(markup).toContain('type="button"')
    expect(markup).toContain('disabled=""')
    expect(markup).toContain('class="ui-button custom"')
    expect(markup).toContain('Save')
  })

  it('associates input labels and errors accessibly', () => {
    const markup = renderToStaticMarkup(
      <Input label="Item name" error="A name is required" />,
    )

    expect(markup).toContain('<label for="')
    expect(markup).toContain('>Item name</label>')
    expect(markup).toContain('aria-invalid="true"')
    expect(markup).toContain('role="alert"')
    expect(markup).toContain('A name is required')
  })

  it('renders the modal only when open and exposes its dialog semantics', () => {
    const onClose = vi.fn()

    expect(
      renderToStaticMarkup(
        <Modal isOpen={false} onClose={onClose} title="Edit item">
          Form
        </Modal>,
      ),
    ).toBe('')

    const markup = renderToStaticMarkup(
      <Modal isOpen onClose={onClose} title="Edit item">
        Form
      </Modal>,
    )

    expect(markup).toContain('role="dialog"')
    expect(markup).toContain('aria-modal="true"')
    expect(markup).toContain('aria-label="Close dialog"')
    expect(markup).toContain('Edit item')
    expect(markup).toContain('Form')
  })

  it('provides an accessible status spinner and a content badge', () => {
    const spinnerMarkup = renderToStaticMarkup(<Spinner label="Saving" />)
    const badgeMarkup = renderToStaticMarkup(<Badge>Top</Badge>)

    expect(spinnerMarkup).toContain('role="status"')
    expect(spinnerMarkup).toContain('aria-label="Saving"')
    expect(spinnerMarkup).toContain('aria-hidden="true"')
    expect(badgeMarkup).toContain('class="ui-badge"')
    expect(badgeMarkup).toContain('Top')
  })
})
