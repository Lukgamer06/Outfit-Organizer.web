import { isValidElement } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AutotagTimeoutError } from '@/services/autotagService'
import { Button, Input } from '@/components/common'
import type {
  AutotagResult,
  ColorTag,
  Item,
  ItemCategory,
  StyleTag,
  WeatherWeight,
} from '@/types'
import { ItemForm, mergeAutotagResult } from './ItemForm'
import type { ItemFormFields, ItemFormValues } from './ItemForm'

const hookMocks = vi.hoisted(() => {
  let cursor = 0
  const stateSlots: unknown[] = []
  const refSlots: Array<{ current: unknown }> = []
  const pickerInputs = new Map<string, EventTarget>()
  const effectSlots: Array<{
    dependencies: readonly unknown[] | undefined
    cleanup?: () => void
  }> = []
  let scheduledEffects: Array<() => void> = []

  return {
    useState: vi.fn((initial: unknown) => {
      const index = cursor++
      if (!(index in stateSlots)) {
        stateSlots[index] =
          typeof initial === 'function' ? (initial as () => unknown)() : initial
      }

      return [
        stateSlots[index],
        (value: unknown) => {
          stateSlots[index] =
            typeof value === 'function'
              ? (value as (previous: unknown) => unknown)(stateSlots[index])
              : value
        },
      ]
    }),
    useRef: vi.fn((initial: unknown) => {
      const index = cursor++
      refSlots[index] ??= { current: initial }
      return refSlots[index]
    }),
    useEffect: vi.fn(
      (
        callback: () => void | (() => void),
        dependencies?: readonly unknown[],
      ) => {
        const index = cursor++
        const previous = effectSlots[index]
        const changed =
          !previous ||
          !dependencies ||
          !previous.dependencies ||
          dependencies.length !== previous.dependencies.length ||
          dependencies.some(
            (dependency, dependencyIndex) =>
              !Object.is(dependency, previous.dependencies?.[dependencyIndex]),
          )

        if (changed) {
          scheduledEffects.push(() => {
            previous?.cleanup?.()
            const cleanup = callback()
            effectSlots[index] = {
              dependencies,
              ...(typeof cleanup === 'function' && { cleanup }),
            }
          })
        }
      },
    ),
    beginRender: () => {
      cursor = 0
      scheduledEffects = []
    },
    flushEffects: () => {
      const effects = scheduledEffects
      scheduledEffects = []
      effects.forEach((effect) => effect())
    },
    getPickerInput: (name: string) => pickerInputs.get(name),
    setPickerInput: (name: string, input: EventTarget) => {
      pickerInputs.set(name, input)
    },
    reset: () => {
      effectSlots.forEach((effect) => effect.cleanup?.())
      cursor = 0
      stateSlots.length = 0
      refSlots.length = 0
      effectSlots.length = 0
      pickerInputs.clear()
      scheduledEffects = []
    },
  }
})

const autotagMocks = vi.hoisted(() => {
  const state = {
    analyze: vi.fn(async () => {}),
    isLoading: false,
    result: null as AutotagResult | null,
    error: null as unknown,
  }

  return {
    state,
    useAutotagging: vi.fn(() => state),
  }
})

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useState: hookMocks.useState,
    useRef: hookMocks.useRef,
    useEffect: hookMocks.useEffect,
  }
})

vi.mock('@/hooks/useAutotagging', () => ({
  useAutotagging: autotagMocks.useAutotagging,
}))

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

const getElement = (
  node: ReactNode,
  predicate: (element: TestElement) => boolean,
): TestElement => {
  const element = findElements(node, predicate)[0]
  if (!element) throw new Error('Expected form control was not rendered.')
  return element
}

const fields: ItemFormFields = {
  category: '',
  primaryColor: '',
  name: '',
  styleTags: [],
  minTemp: '',
  maxTemp: '',
  rainSuitable: false,
  weatherWeight: '',
}

const autotagResultArbitrary: fc.Arbitrary<AutotagResult> = fc
  .record({
    category: fc.constantFrom<ItemCategory>(
      'Top',
      'Bottom',
      'Dress',
      'Footwear',
      'Accessory',
      'Outerwear',
    ),
    primaryColor: fc.constantFrom<ColorTag>(
      'Black',
      'White',
      'Gray',
      'Blue',
      'Red',
      'Green',
      'Brown',
      'Beige',
      'Pink',
      'Purple',
      'Yellow',
      'Orange',
    ),
    styleTags: fc.uniqueArray(
      fc.constantFrom<StyleTag>(
        'Casual',
        'Formal',
        'Sport',
        'Streetwear',
        'Business',
        'Party',
      ),
      { maxLength: 6 },
    ),
    minTemp: fc.integer({ min: -50, max: 50 }),
    maxTemp: fc.integer({ min: -50, max: 50 }),
    rainSuitable: fc.boolean(),
    weatherWeight: fc.constantFrom<WeatherWeight>('Light', 'Medium', 'Heavy'),
  })
  .map(({ minTemp, maxTemp, ...result }) => ({
    ...result,
    minTemp: Math.min(minTemp, maxTemp),
    maxTemp: Math.max(minTemp, maxTemp),
  }))

let onSubmit: ReturnType<
  typeof vi.fn<(values: ItemFormValues) => void | Promise<void>>
>
let initialItem: Item | undefined

const renderForm = (): ReactElement => {
  hookMocks.beginRender()
  const form = ItemForm({ initialItem, onSubmit })
  const pickerElements = findElements(
    form,
    (element) => element.type === 'input' && element.props.type === 'file',
  )
  pickerElements.forEach((element, index) => {
    const name = index === 0 ? 'camera' : 'gallery'
    const input = hookMocks.getPickerInput(name) ?? new EventTarget()
    const ref = (element as ReactElement & { ref?: { current: unknown } }).ref
    if (ref) ref.current = input
    hookMocks.setPickerInput(name, input)
  })
  hookMocks.flushEffects()
  hookMocks.beginRender()
  const updatedForm = ItemForm({ initialItem, onSubmit })
  hookMocks.flushEffects()
  return updatedForm
}

const changeControl = (
  form: ReactElement,
  predicate: (element: TestElement) => boolean,
  currentTarget: { value?: string; checked?: boolean; files?: File[] },
): ReactElement => {
  const control = getElement(form, predicate)
  const onChange = control.props.onChange as (event: {
    currentTarget: typeof currentTarget
  }) => void
  onChange({ currentTarget })
  return renderForm()
}

const chooseManualImageUrl = (form: ReactElement): ReactElement => {
  const cameraPicker = getElement(
    form,
    (element) => element.props['aria-label'] === 'Take item photo',
  )
  expect(cameraPicker.props.onCancel).toBeUndefined()
  hookMocks.getPickerInput('camera')?.dispatchEvent(new Event('cancel'))
  form = renderForm()
  return changeControl(
    form,
    (element) => element.type === Input && element.props.name === 'imageUrl',
    { value: 'https://example.com/item.png' },
  )
}

const fillRequiredMetadata = (
  initialForm: ReactElement,
  minTemp = '5',
  maxTemp = '20',
): ReactElement => {
  let form = initialForm
  form = changeControl(
    form,
    (element) => element.type === 'select' && element.props.name === 'category',
    { value: 'Top' },
  )
  form = changeControl(
    form,
    (element) =>
      element.type === 'select' && element.props.name === 'primaryColor',
    { value: 'Blue' },
  )
  form = changeControl(
    form,
    (element) =>
      element.type === 'input' &&
      element.props.name === 'styleTags' &&
      element.props.value === 'Casual',
    { value: 'Casual', checked: true },
  )
  form = changeControl(
    form,
    (element) => element.type === Input && element.props.name === 'minTemp',
    { value: minTemp },
  )
  form = changeControl(
    form,
    (element) => element.type === Input && element.props.name === 'maxTemp',
    { value: maxTemp },
  )
  return changeControl(
    form,
    (element) =>
      element.type === 'select' && element.props.name === 'weatherWeight',
    { value: 'Medium' },
  )
}

const submitForm = async (form: ReactElement): Promise<void> => {
  const formElement = getElement(form, (element) => element.type === 'form')
  const onSubmitForm = formElement.props.onSubmit as (event: {
    preventDefault: () => void
  }) => Promise<void>
  await onSubmitForm({ preventDefault: vi.fn() })
}

describe('ItemForm', () => {
  beforeEach(() => {
    hookMocks.reset()
    autotagMocks.state.analyze.mockReset().mockResolvedValue(undefined)
    autotagMocks.state.isLoading = false
    autotagMocks.state.result = null
    autotagMocks.state.error = null
    autotagMocks.useAutotagging.mockClear()
    onSubmit = vi.fn<(values: ItemFormValues) => void | Promise<void>>()
    initialItem = undefined
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('offers camera, gallery, and permission-denied URL fallback', () => {
    let form = renderForm()
    const fileInputs = findElements(
      form,
      (element) => element.type === 'input' && element.props.type === 'file',
    )

    expect(fileInputs).toHaveLength(2)
    expect(fileInputs.map((input) => input.props.accept)).toEqual([
      'image/*',
      'image/*',
    ])
    expect(fileInputs[0].props.capture).toBe('environment')
    expect(
      findElements(
        form,
        (element) =>
          element.type === Input && element.props.name === 'imageUrl',
      ),
    ).toHaveLength(0)

    hookMocks.getPickerInput('camera')?.dispatchEvent(new Event('cancel'))
    form = renderForm()
    expect(renderToStaticMarkup(form)).toContain(
      'Camera or gallery access was denied or unavailable.',
    )
    form = changeControl(
      form,
      (element) => element.type === Input && element.props.name === 'imageUrl',
      { value: 'https://example.com/item.png' },
    )
    expect(
      findElements(
        form,
        (element) =>
          element.type === Input && element.props.name === 'imageUrl',
      ),
    ).toHaveLength(1)
    expect(renderToStaticMarkup(form)).not.toContain(
      'Camera or gallery access was denied or unavailable.',
    )
  })

  it('previews a selected image and sends it to the autotagging hook', async () => {
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:item-preview'),
      revokeObjectURL: vi.fn(),
    })
    const file = new File(['image'], 'shirt.png', { type: 'image/png' })
    let form = renderForm()
    const galleryPicker = getElement(
      form,
      (element) => element.props['aria-label'] === 'Upload item image',
    )
    const onChange = galleryPicker.props.onChange as (event: {
      currentTarget: { files: File[] }
    }) => void
    onChange({ currentTarget: { files: [file] } })
    form = renderForm()

    expect(renderToStaticMarkup(form)).toContain('src="blob:item-preview"')
    const autotagButton = getElement(
      form,
      (element) =>
        element.type === Button &&
        element.props['aria-label'] === 'Autotag with AI',
    )
    const onClick = autotagButton.props.onClick as () => Promise<void>
    await onClick()

    expect(autotagMocks.state.analyze).toHaveBeenCalledWith(file)
  })

  it('saves manually entered metadata and validates the temperature range', async () => {
    let form = chooseManualImageUrl(renderForm())
    form = fillRequiredMetadata(form)
    form = changeControl(
      form,
      (element) => element.type === Input && element.props.name === 'name',
      { value: 'Blue shirt' },
    )
    await submitForm(form)

    expect(onSubmit).toHaveBeenCalledWith({
      image: { kind: 'url', url: 'https://example.com/item.png' },
      category: 'Top',
      primaryColor: 'Blue',
      name: 'Blue shirt',
      styleTags: ['Casual'],
      minTemp: 5,
      maxTemp: 20,
      rainSuitable: false,
      weatherWeight: 'Medium',
    })

    onSubmit.mockClear()
    form = chooseManualImageUrl(renderForm())
    form = fillRequiredMetadata(form, '21', '20')
    await submitForm(form)
    expect(onSubmit).not.toHaveBeenCalled()
    expect(renderToStaticMarkup(renderForm())).toContain(
      'Minimum temperature cannot exceed maximum temperature.',
    )
  })

  it('pre-populates all editable values for an existing item', () => {
    initialItem = {
      id: 'item-1',
      userId: 'user-1',
      imageUrl: 'https://example.com/coat.png',
      category: 'Outerwear',
      primaryColor: 'Red',
      name: 'Rain coat',
      styleTags: ['Casual', 'Streetwear'],
      minTemp: -5,
      maxTemp: 12,
      rainSuitable: true,
      weatherWeight: 'Heavy',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      syncStatus: 'synced',
    }

    const form = renderForm()
    expect(renderToStaticMarkup(form)).toContain(
      'src="https://example.com/coat.png"',
    )
    expect(
      getElement(
        form,
        (element) =>
          element.type === 'select' && element.props.name === 'category',
      ).props.value,
    ).toBe('Outerwear')
    expect(
      getElement(
        form,
        (element) => element.type === Input && element.props.name === 'name',
      ).props.value,
    ).toBe('Rain coat')
    expect(
      getElement(
        form,
        (element) => element.type === 'input' && element.props.role === 'switch',
      ).props.checked,
    ).toBe(true)
  })

  it('Property 26: Autotag response populates every returned field', () => {
    fc.assert(
      fc.property(autotagResultArbitrary, (result) => {
        const populated = mergeAutotagResult(fields, result)

        expect(populated).toMatchObject({
          category: result.category,
          primaryColor: result.primaryColor,
          styleTags: result.styleTags,
          minTemp: String(result.minTemp),
          maxTemp: String(result.maxTemp),
          rainSuitable: result.rainSuitable,
          weatherWeight: result.weatherWeight,
        })
      }),
      { numRuns: 100 },
    )

    const result: AutotagResult = {
      category: 'Bottom',
      primaryColor: 'Green',
      styleTags: ['Formal', 'Business'],
      minTemp: 0,
      maxTemp: 0,
      rainSuitable: false,
      weatherWeight: 'Heavy',
    }
    autotagMocks.state.result = result
    let form = renderForm()
    form = renderForm()

    expect(
      getElement(
        form,
        (element) =>
          element.type === 'select' && element.props.name === 'category',
      ).props.value,
    ).toBe('Bottom')
    expect(
      getElement(
        form,
        (element) =>
          element.type === 'select' && element.props.name === 'primaryColor',
      ).props.value,
    ).toBe('Green')
    expect(
      getElement(
        form,
        (element) => element.type === Input && element.props.name === 'minTemp',
      ).props.value,
    ).toBe('0')
    expect(
      getElement(
        form,
        (element) =>
          element.type === 'input' &&
          element.props.name === 'styleTags' &&
          element.props.value === 'Business',
      ).props.checked,
    ).toBe(true)
    expect(
      getElement(
        form,
        (element) =>
          element.type === 'input' && element.props.role === 'switch',
      ).props.checked,
    ).toBe(false)
    const suggestionMarkup = renderToStaticMarkup(form)
    expect(suggestionMarkup).toContain('aria-label="Accept suggested Category"')
    expect(suggestionMarkup).toContain('aria-label="Edit Category"')
    expect(suggestionMarkup).toContain('aria-label="Clear suggested Category"')

    const focus = vi.fn()
    vi.stubGlobal('document', {
      getElementById: vi.fn(() => ({ focus })),
    })
    const editCategory = getElement(
      form,
      (element) =>
        element.type === Button && element.props['aria-label'] === 'Edit Category',
    )
    const focusCategory = editCategory.props.onClick as () => void
    focusCategory()
    expect(document.getElementById).toHaveBeenCalledWith('item-category')
    expect(focus).toHaveBeenCalledOnce()

    const clearColor = getElement(
      form,
      (element) =>
        element.type === Button &&
        element.props['aria-label'] === 'Clear suggested Primary color',
    )
    const clearColorSuggestion = clearColor.props.onClick as () => void
    clearColorSuggestion()
    form = renderForm()
    expect(
      getElement(
        form,
        (element) =>
          element.type === 'select' && element.props.name === 'primaryColor',
      ).props.value,
    ).toBe('')

    const categorySelect = getElement(
      form,
      (element) =>
        element.type === 'select' && element.props.name === 'category',
    )
    const changeCategory = categorySelect.props.onChange as (event: {
      currentTarget: { value: string }
    }) => void
    changeCategory({ currentTarget: { value: 'Top' } })
    form = renderForm()
    const acceptCategory = getElement(
      form,
      (element) =>
        element.type === Button &&
        element.props['aria-label'] === 'Accept suggested Category',
    )
    const acceptCategorySuggestion = acceptCategory.props.onClick as () => void
    acceptCategorySuggestion()
    form = renderForm()
    expect(
      getElement(
        form,
        (element) =>
          element.type === 'select' && element.props.name === 'category',
      ).props.value,
    ).toBe('Bottom')
  })

  it('clears metadata after autotag timeout and leaves manual edits intact', () => {
    let form = renderForm()
    form = changeControl(
      form,
      (element) =>
        element.type === 'select' && element.props.name === 'category',
      { value: 'Top' },
    )
    autotagMocks.state.error = new AutotagTimeoutError()
    form = renderForm()
    form = renderForm()

    expect(
      getElement(
        form,
        (element) =>
          element.type === 'select' && element.props.name === 'category',
      ).props.value,
    ).toBe('')
    expect(renderToStaticMarkup(form)).toContain(
      'Autotag unavailable. Enter item details manually.',
    )

    form = changeControl(
      form,
      (element) =>
        element.type === 'select' && element.props.name === 'category',
      { value: 'Dress' },
    )
    expect(
      getElement(
        form,
        (element) =>
          element.type === 'select' && element.props.name === 'category',
      ).props.value,
    ).toBe('Dress')
  })

  it('shows the loading indicator while the service analyzes an image', () => {
    autotagMocks.state.isLoading = true
    const markup = renderToStaticMarkup(renderForm())

    expect(markup).toContain('aria-label="Analyzing item"')
    expect(markup).toContain('Autotag with AI')
  })
})
