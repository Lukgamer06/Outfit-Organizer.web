import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { AutotagTimeoutError } from '@/services/autotagService'
import { useAutotagging } from '@/hooks/useAutotagging'
import type { NewItem } from '@/stores/wardrobeStore'
import type { Item } from '@/types'
import type {
  AutotagResult,
  ColorTag,
  ItemImageSource,
  ItemCategory,
  StyleTag,
  WeatherWeight,
} from '@/types'
import { Button, Input, ItemImage, Spinner } from '@/components/common'

export type { ItemImageSource } from '@/types'

const categories: readonly ItemCategory[] = [
  'Top',
  'Bottom',
  'Dress',
  'Footwear',
  'Accessory',
  'Outerwear',
]

const colors: readonly ColorTag[] = [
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
]

const styleTags: readonly StyleTag[] = [
  'Casual',
  'Formal',
  'Sport',
  'Streetwear',
  'Business',
  'Party',
]

const weatherWeights: readonly WeatherWeight[] = ['Light', 'Medium', 'Heavy']
const temperatureRanges = [
  { min: '-5', max: '10', label: '-5–10° Frío' },
  { min: '10', max: '18', label: '10–18° Fresco' },
  { min: '15', max: '20', label: '15–20° Templado' },
  { min: '18', max: '28', label: '18–28° Cálido' },
  { min: '25', max: '40', label: '25–40° Calor' },
] as const

const getClosestTemperatureRange = (
  minTemp: string,
  maxTemp: string,
): (typeof temperatureRanges)[number] | undefined => {
  const min = Number(minTemp)
  const max = Number(maxTemp)
  if (!Number.isFinite(min) || !Number.isFinite(max)) return undefined

  return temperatureRanges.reduce<(typeof temperatureRanges)[number] | undefined>(
    (closest, range) => {
      const distance =
        Math.abs(min - Number(range.min)) +
        Math.abs(max - Number(range.max))
      if (!closest) return range
      const closestDistance =
        Math.abs(min - Number(closest.min)) +
        Math.abs(max - Number(closest.max))
      return distance < closestDistance ? range : closest
    },
    undefined,
  )
}
const colorHex: Record<ColorTag, string> = {
  Black: '#17191f',
  White: '#ffffff',
  Gray: '#9aa0a6',
  Blue: '#4c66d9',
  Red: '#ef4444',
  Green: '#22a06b',
  Brown: '#8b5a36',
  Beige: '#dfc89f',
  Pink: '#f4a5b7',
  Purple: '#7c4db1',
  Yellow: '#e8bf32',
  Orange: '#ed8a42',
}
const categoryLabels: Record<ItemCategory, string> = {
  Top: 'Top',
  Bottom: 'Bottom',
  Dress: 'Vestido',
  Footwear: 'Calzado',
  Accessory: 'Accesorio',
  Outerwear: 'Abrigo',
}
const styleLabels: Record<StyleTag, string> = {
  Casual: 'Casual',
  Formal: 'Formal',
  Sport: 'Deportivo',
  Streetwear: 'Streetwear',
  Business: 'Business',
  Party: 'Fiesta',
}

type SuggestionField = keyof AutotagResult

export interface ItemFormFields {
  category: ItemCategory | ''
  primaryColor: ColorTag | ''
  name: string
  styleTags: StyleTag[]
  minTemp: string
  maxTemp: string
  rainSuitable: boolean
  weatherWeight: WeatherWeight | ''
}

export type ItemFormValues = Omit<NewItem, 'imageUrl' | 'imageLocalKey'> & {
  image: ItemImageSource
}

export interface ItemFormProps {
  initialItem?: Item
  onSubmit: (values: ItemFormValues) => void | Promise<void>
  onCancel?: () => void
  onDelete?: () => void | Promise<void>
}

const emptyFields = (): ItemFormFields => ({
  category: '',
  primaryColor: '',
  name: '',
  styleTags: [],
  minTemp: '',
  maxTemp: '',
  rainSuitable: false,
  weatherWeight: '',
})

const fieldsFromItem = (item?: Item): ItemFormFields => ({
  category: item?.category ?? '',
  primaryColor: item?.primaryColor ?? '',
  name: item?.name ?? '',
  styleTags: item?.styleTags ?? [],
  minTemp: item ? String(item.minTemp) : '',
  maxTemp: item ? String(item.maxTemp) : '',
  rainSuitable: item?.rainSuitable ?? false,
  weatherWeight: item?.weatherWeight ?? '',
})

export const mergeAutotagResult = (
  fields: ItemFormFields,
  result: AutotagResult,
): ItemFormFields => ({
  ...fields,
  ...(result.category !== undefined && { category: result.category }),
  ...(result.primaryColor !== undefined && {
    primaryColor: result.primaryColor,
  }),
  ...(result.styleTags !== undefined && { styleTags: result.styleTags }),
  ...(result.minTemp !== undefined && { minTemp: String(result.minTemp) }),
  ...(result.maxTemp !== undefined && { maxTemp: String(result.maxTemp) }),
  ...(result.rainSuitable !== undefined && {
    rainSuitable: result.rainSuitable,
  }),
  ...(result.weatherWeight !== undefined && {
    weatherWeight: result.weatherWeight,
  }),
})

const suggestionLabels: Record<SuggestionField, string> = {
  category: 'Category',
  primaryColor: 'Primary color',
  styleTags: 'Style tags',
  minTemp: 'Minimum temperature',
  maxTemp: 'Maximum temperature',
  rainSuitable: 'Rain suitability',
  weatherWeight: 'Weather weight',
}

const suggestionFieldIds: Record<SuggestionField, string> = {
  category: 'item-category',
  primaryColor: 'item-primary-color',
  styleTags: 'item-style-tag-casual',
  minTemp: 'item-min-temp',
  maxTemp: 'item-max-temp',
  rainSuitable: 'item-rain-suitable',
  weatherWeight: 'item-weather-weight',
}

const formatSuggestion = (
  value: NonNullable<AutotagResult[SuggestionField]>,
): string => {
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'boolean') return value ? 'Suitable' : 'Not suitable'
  return String(value)
}

const validationMessage = (
  fields: ItemFormFields,
  hasImage: boolean,
): string | null => {
  if (!hasImage) return 'Choose an image or enter an image URL.'
  if (!fields.category) return 'Select a category.'
  if (!fields.primaryColor) return 'Select a primary color.'
  if (fields.styleTags.length === 0) return 'Select at least one style tag.'
  if (fields.minTemp.trim() === '' || fields.maxTemp.trim() === '') {
    return 'Enter both minimum and maximum temperatures.'
  }

  const minTemp = Number(fields.minTemp)
  const maxTemp = Number(fields.maxTemp)
  if (!Number.isFinite(minTemp) || !Number.isFinite(maxTemp)) {
    return 'Enter valid minimum and maximum temperatures.'
  }
  if (minTemp > maxTemp) {
    return 'Minimum temperature cannot exceed maximum temperature.'
  }
  if (!fields.weatherWeight) return 'Select a weather weight.'
  return null
}

const messageFromError = (reason: unknown): string =>
  reason instanceof Error ? reason.message : 'Unable to save the item.'

const isValidImageUrl = (value: string): boolean => {
  try {
    new URL(value)
    return true
  } catch {
    return false
  }
}

const parseOption = <Value extends string>(
  value: string,
  options: readonly Value[],
  label: string,
): Value | '' => {
  if (value === '') return ''
  const option = options.find((candidate) => candidate === value)
  if (!option) throw new Error(`Unsupported ${label}: ${value}`)
  return option
}

export const ItemForm = ({
  initialItem,
  onSubmit,
  onCancel,
  onDelete,
}: ItemFormProps) => {
  const [fields, setFields] = useState<ItemFormFields>(() =>
    fieldsFromItem(initialItem),
  )
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imageUrl, setImageUrl] = useState(initialItem?.imageUrl ?? '')
  const [imagePreviewUrl, setImagePreviewUrl] = useState(
    initialItem?.imageUrl ?? '',
  )
  const [showImageUrl, setShowImageUrl] = useState(false)
  const [imagePickerError, setImagePickerError] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<AutotagResult>({})
  const [notification, setNotification] = useState<string | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [submissionError, setSubmissionError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const { analyze, isLoading, result, error } = useAutotagging()

  useEffect(() => {
    if (!result) return
    setSuggestions(result)
    setFields((current) => mergeAutotagResult(current, result))
    setNotification(null)
  }, [result])

  useEffect(() => {
    if (!error) return

    if (error instanceof AutotagTimeoutError) {
      setFields(emptyFields())
      setSuggestions({})
      setNotification('Autotag unavailable. Enter item details manually.')
      return
    }

    setNotification(
      error instanceof Error
        ? `Autotagging failed: ${error.message}`
        : 'Autotagging failed.',
    )
  }, [error])

  useEffect(() => {
    if (!imageFile) {
      setImagePreviewUrl(imageUrl)
      return
    }

    const objectUrl = URL.createObjectURL(imageFile)
    setImagePreviewUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [imageFile, imageUrl])

  useEffect(() => {
    const handlePickerCancel = () => {
      setImagePickerError(
        'Camera or gallery access was denied or unavailable. Enter an image URL instead.',
      )
      setShowImageUrl(true)
    }
    const pickerInputs = [cameraInputRef.current, galleryInputRef.current]

    pickerInputs.forEach((input) =>
      input?.addEventListener('cancel', handlePickerCancel),
    )
    return () => {
      pickerInputs.forEach((input) =>
        input?.removeEventListener('cancel', handlePickerCancel),
      )
    }
  }, [])

  const updateField = <Key extends keyof ItemFormFields>(
    key: Key,
    value: ItemFormFields[Key],
  ) => {
    setFields((current) => ({ ...current, [key]: value }))
    setValidationError(null)
  }

  const removeSuggestion = (field: SuggestionField) => {
    setSuggestions((current) => {
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  const acceptSuggestion = (field: SuggestionField) => {
    switch (field) {
      case 'category':
        if (suggestions.category !== undefined) {
          updateField('category', suggestions.category)
        }
        break
      case 'primaryColor':
        if (suggestions.primaryColor !== undefined) {
          updateField('primaryColor', suggestions.primaryColor)
        }
        break
      case 'styleTags':
        if (suggestions.styleTags !== undefined) {
          updateField('styleTags', suggestions.styleTags)
        }
        break
      case 'minTemp':
        if (suggestions.minTemp !== undefined) {
          updateField('minTemp', String(suggestions.minTemp))
        }
        break
      case 'maxTemp':
        if (suggestions.maxTemp !== undefined) {
          updateField('maxTemp', String(suggestions.maxTemp))
        }
        break
      case 'rainSuitable':
        if (suggestions.rainSuitable !== undefined) {
          updateField('rainSuitable', suggestions.rainSuitable)
        }
        break
      case 'weatherWeight':
        if (suggestions.weatherWeight !== undefined) {
          updateField('weatherWeight', suggestions.weatherWeight)
        }
        break
    }
    removeSuggestion(field)
  }

  const clearSuggestion = (field: SuggestionField) => {
    switch (field) {
      case 'category':
        updateField('category', '')
        break
      case 'primaryColor':
        updateField('primaryColor', '')
        break
      case 'styleTags':
        updateField('styleTags', [])
        break
      case 'minTemp':
        updateField('minTemp', '')
        break
      case 'maxTemp':
        updateField('maxTemp', '')
        break
      case 'rainSuitable':
        updateField('rainSuitable', false)
        break
      case 'weatherWeight':
        updateField('weatherWeight', '')
        break
    }
    removeSuggestion(field)
  }

  const renderSuggestionControls = (field: SuggestionField) => {
    const suggestion = suggestions[field]
    if (suggestion === undefined) return null

    const label = suggestionLabels[field]
    return (
      <div
        aria-label={`${label} suggestion`}
        className="wardrobe-suggestion"
        key={field}
      >
        <span>AI suggestion: {formatSuggestion(suggestion)}</span>
        <Button
          aria-label={`Accept suggested ${label}`}
          onClick={() => acceptSuggestion(field)}
        >
          Accept
        </Button>
        <Button
          aria-label={`Edit ${label}`}
          onClick={() => {
            const fieldElement = document.getElementById(
              suggestionFieldIds[field],
            )
            if (!fieldElement) {
              throw new Error(`Missing item form field: ${field}`)
            }
            fieldElement.focus()
          }}
        >
          Edit
        </Button>
        <Button
          aria-label={`Clear suggested ${label}`}
          onClick={() => clearSuggestion(field)}
        >
          Clear
        </Button>
      </div>
    )
  }

  const handleImageChange = (file: File | undefined) => {
    if (!file) return
    setImagePickerError(null)
    setValidationError(null)
    setSuggestions({})
    if (file.type !== '' && !file.type.startsWith('image/')) {
      setImagePickerError('Select a valid image file or enter an image URL.')
      setShowImageUrl(true)
      return
    }

    setImageFile(file)
    setImageUrl('')
    setShowImageUrl(false)
  }

  const handleAutotag = async () => {
    if (!imageFile) return
    setNotification(null)
    setSuggestions({})
    await analyze(imageFile)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setValidationError(null)
    setSubmissionError(null)

    const trimmedImageUrl = imageUrl.trim()
    if (!imageFile && trimmedImageUrl && !isValidImageUrl(trimmedImageUrl)) {
      setValidationError('Enter a valid image URL.')
      return
    }

    const image: ItemImageSource | null = imageFile
      ? { kind: 'file', file: imageFile }
      : trimmedImageUrl
        ? { kind: 'url', url: trimmedImageUrl }
        : null
    const message = validationMessage(fields, image !== null)
    if (message) {
      setValidationError(message)
      return
    }

    if (
      !image ||
      !fields.category ||
      !fields.primaryColor ||
      !fields.weatherWeight
    ) {
      setValidationError('Complete all required item fields before saving.')
      return
    }

    setIsSaving(true)
    try {
      await onSubmit({
        image,
        category: fields.category,
        primaryColor: fields.primaryColor,
        name: fields.name.trim() || undefined,
        styleTags: fields.styleTags,
        minTemp: Number(fields.minTemp),
        maxTemp: Number(fields.maxTemp),
        rainSuitable: fields.rainSuitable,
        weatherWeight: fields.weatherWeight,
      })
    } catch (reason: unknown) {
      setSubmissionError(messageFromError(reason))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form className="wardrobe-item-form" onSubmit={handleSubmit}>
      <header className="wardrobe-item-form__header">
        <button type="button" onClick={onCancel}>Cancelar</button>
        <strong>{initialItem ? 'Editar prenda' : 'Nueva prenda'}</strong>
        <button type="submit" disabled={isSaving || isLoading}>
          {isSaving ? 'Guardando…' : 'Guardar'}
        </button>
      </header>
      <fieldset className="wardrobe-image-picker">
        <legend>Imagen de la prenda</legend>
        <div className="wardrobe-image-picker__actions">
          <Button
            disabled={isLoading || isSaving}
            onClick={() => cameraInputRef.current?.click()}
          >
            Añadir foto
          </Button>
          <Button
            disabled={isLoading || isSaving}
            onClick={() => galleryInputRef.current?.click()}
          >
            Subir de galería
          </Button>
        </div>
        <input
          accept="image/*"
          aria-label="Take item photo"
          capture="environment"
          className="wardrobe-file-input"
          onChange={(event) =>
            handleImageChange(event.currentTarget.files?.[0])
          }
          ref={cameraInputRef}
          tabIndex={-1}
          type="file"
        />
        <input
          accept="image/*"
          aria-label="Upload item image"
          className="wardrobe-file-input"
          onChange={(event) =>
            handleImageChange(event.currentTarget.files?.[0])
          }
          ref={galleryInputRef}
          tabIndex={-1}
          type="file"
        />
        {showImageUrl && (
          <Input
            autoComplete="url"
            id="item-image-url"
            label="Image URL"
            name="imageUrl"
            onChange={(event) => {
              setImageUrl(event.currentTarget.value)
              setImageFile(null)
              setImagePickerError(null)
              setSuggestions({})
              setValidationError(null)
            }}
            required={!imageFile}
            type="url"
            value={imageUrl}
          />
        )}
        {imagePickerError && <p role="alert">{imagePickerError}</p>}
        {imagePreviewUrl && (
          initialItem && !imageFile ? (
            <ItemImage
              alt="Vista previa de la prenda"
              className="wardrobe-item-form__preview"
              item={initialItem}
            />
          ) : (
            <img
              alt="Vista previa de la prenda"
              className="wardrobe-item-form__preview"
              src={imagePreviewUrl}
            />
          )
        )}
        <Button
          aria-label="Autotag with AI"
          className="wardrobe-item-form__autotag"
          disabled={!imageFile || isLoading || isSaving}
          onClick={handleAutotag}
        >
          ✦ Autocompletar con IA
        </Button>
      </fieldset>

      <div className="wardrobe-item-form__fields">
        <div className="ui-field">
          <label htmlFor="item-category">Categoría</label>
          <select
            id="item-category"
            name="category"
            onChange={(event) =>
              updateField(
                'category',
                parseOption(event.currentTarget.value, categories, 'category'),
              )
            }
            required
            value={fields.category}
          >
            <option value="">Select a category</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {categoryLabels[category]}
              </option>
            ))}
          </select>
          <div className="wardrobe-category-grid" aria-label="Categorías">
            {categories.map((category) => (
              <button
                aria-pressed={fields.category === category}
                className="wardrobe-category-option"
                key={category}
                onClick={() => updateField('category', category)}
                type="button"
              >
                {categoryLabels[category]}
              </button>
            ))}
          </div>
          {renderSuggestionControls('category')}
        </div>

        <div className="ui-field">
          <label htmlFor="item-primary-color">Color principal</label>
          <select
            id="item-primary-color"
            name="primaryColor"
            onChange={(event) =>
              updateField(
                'primaryColor',
                parseOption(event.currentTarget.value, colors, 'primary color'),
              )
            }
            required
            value={fields.primaryColor}
          >
            <option value="">Select a color</option>
            {colors.map((color) => (
              <option key={color} value={color}>
                {color}
              </option>
            ))}
          </select>
          <div className="wardrobe-color-grid" aria-label="Colores principales">
            {colors.map((color) => (
              <button
                aria-label={color}
                aria-pressed={fields.primaryColor === color}
                className="wardrobe-color-option"
                key={color}
                onClick={() => updateField('primaryColor', color)}
                style={{ backgroundColor: colorHex[color] }}
                type="button"
              >
                <span aria-hidden="true" />
              </button>
            ))}
          </div>
          {renderSuggestionControls('primaryColor')}
        </div>

        <Input
          id="item-name"
          label="Nombre"
          name="name"
          onChange={(event) => updateField('name', event.currentTarget.value)}
          value={fields.name}
        />

        <fieldset className="wardrobe-style-tags">
          <legend>Estilos (mínimo uno)</legend>
          {styleTags.map((tag) => (
            <label className="wardrobe-choice" key={tag}>
              <input
                checked={fields.styleTags.includes(tag)}
                id={`item-style-tag-${tag.toLowerCase()}`}
                name="styleTags"
                onChange={(event) =>
                  updateField(
                    'styleTags',
                    event.currentTarget.checked
                      ? [...fields.styleTags, tag]
                      : fields.styleTags.filter((selected) => selected !== tag),
                  )
                }
                type="checkbox"
                value={tag}
              />
              {styleLabels[tag]}
            </label>
          ))}
          {renderSuggestionControls('styleTags')}
        </fieldset>

        <div className="wardrobe-temperature-preset">
          <label htmlFor="item-temperature-preset">Rango de temperatura</label>
          <select
            id="item-temperature-preset"
            onChange={(event) => {
              const range = temperatureRanges.find(
                (candidate) => candidate.label === event.currentTarget.value,
              )
              if (!range) return
              updateField('minTemp', range.min)
              updateField('maxTemp', range.max)
            }}
            value={
              temperatureRanges.find(
                (range) =>
                  range.min === fields.minTemp && range.max === fields.maxTemp,
              )?.label ??
              getClosestTemperatureRange(
                fields.minTemp,
                fields.maxTemp,
              )?.label ??
              ''
            }
          >
            <option value="">Seleccionar rango</option>
            {temperatureRanges.map((range) => (
              <option key={range.label} value={range.label}>
                {range.label}
              </option>
            ))}
          </select>
        </div>

        <div className="wardrobe-rain-control">
          <span>Apto para lluvia</span>
          <input
            aria-checked={fields.rainSuitable}
            checked={fields.rainSuitable}
            id="item-rain-suitable"
            hidden
            onChange={(event) =>
              updateField('rainSuitable', event.currentTarget.checked)
            }
            role="switch"
            type="checkbox"
          />
          <button
            aria-pressed={fields.rainSuitable}
            className="wardrobe-rain-button"
            onClick={() =>
              updateField('rainSuitable', !fields.rainSuitable)
            }
            type="button"
          >
            {fields.rainSuitable ? 'Sí' : 'No'}
          </button>
        </div>
        {renderSuggestionControls('rainSuitable')}

        <div className="ui-field">
          <label htmlFor="item-weather-weight">Peso de la prenda</label>
          <select
            id="item-weather-weight"
            name="weatherWeight"
            onChange={(event) =>
              updateField(
                'weatherWeight',
                parseOption(
                  event.currentTarget.value,
                  weatherWeights,
                  'weather weight',
                ),
              )
            }
            required
            value={fields.weatherWeight}
          >
            <option value="">Select a weather weight</option>
            {weatherWeights.map((weight) => (
              <option key={weight} value={weight}>
                {weight}
              </option>
            ))}
          </select>
          <div className="wardrobe-weight-grid" aria-label="Peso de la prenda">
            {weatherWeights.map((weight) => (
              <button
                aria-pressed={fields.weatherWeight === weight}
                className="wardrobe-weight-option"
                key={weight}
                onClick={() => updateField('weatherWeight', weight)}
                type="button"
              >
                {weight === 'Light' ? 'Ligero' : weight === 'Medium' ? 'Medio' : 'Pesado'}
              </button>
            ))}
          </div>
          {renderSuggestionControls('weatherWeight')}
        </div>
      </div>

      {isLoading && <Spinner label="Analyzing item" />}
      {notification && <p role="status">{notification}</p>}
      {validationError && <p role="alert">{validationError}</p>}
      {submissionError && <p role="alert">{submissionError}</p>}

      <div className="wardrobe-item-form__actions">
        <Button disabled={isSaving || isLoading} type="submit">
          {isSaving ? <Spinner label="Guardando prenda" /> : 'Guardar prenda'}
        </Button>
        {onCancel && (
          <Button disabled={isSaving || isLoading} onClick={onCancel}>
            Cancel
          </Button>
        )}
        {onDelete && (
          <Button
            className="wardrobe-item-form__delete"
            disabled={isSaving || isLoading}
            onClick={() => void onDelete()}
            type="button"
          >
            Eliminar prenda
          </Button>
        )}
      </div>
    </form>
  )
}
