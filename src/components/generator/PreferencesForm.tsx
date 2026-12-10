import { useEffect, useState } from 'react'
import { Button, Spinner } from '@/components/common'
import { usePreferencesStore } from '@/stores/preferencesStore'
import type { ColorTag, StyleTag } from '@/types'

const allColors: readonly ColorTag[] = [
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

const allStyleTags: readonly StyleTag[] = [
  'Casual',
  'Formal',
  'Sport',
  'Streetwear',
  'Business',
  'Party',
]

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

interface CheckboxGroupProps<T extends string> {
  legend: string
  name: string
  options: readonly T[]
  selected: T[]
  onChange: (selected: T[]) => void
}

const CheckboxGroup = <T extends string>({
  legend,
  name,
  options,
  selected,
  onChange,
}: CheckboxGroupProps<T>) => (
  <fieldset className="preferences-form__group">
    <legend className="preferences-form__legend">{legend}</legend>
    <div className="preferences-form__options">
      {options.map((option) => (
        <label className="preferences-form__option" key={option}>
          <input
            checked={selected.includes(option)}
            name={name}
            onChange={(event) => {
              const next = event.currentTarget.checked
                ? [...selected, option]
                : selected.filter((v) => v !== option)
              onChange(next)
            }}
            type="checkbox"
            value={option}
          />
          {name === 'colors' ? (
            <span
              aria-label={option}
              className="preferences-form__color"
              style={{ backgroundColor: colorHex[option as ColorTag] }}
            />
          ) : (
            option
          )}
        </label>
      ))}
    </div>
  </fieldset>
)

export const PreferencesForm = () => {
  const profile = usePreferencesStore((state) => state.profile)
  const isLoading = usePreferencesStore((state) => state.isLoading)
  const error = usePreferencesStore((state) => state.error)
  const loadPreferences = usePreferencesStore((state) => state.loadPreferences)
  const savePreferences = usePreferencesStore((state) => state.savePreferences)

  const [colors, setColors] = useState<ColorTag[]>([])
  const [styleTags, setStyleTags] = useState<StyleTag[]>([])
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    void loadPreferences()
  }, [loadPreferences])

  useEffect(() => {
    if (profile) {
      setColors(profile.preferredColors)
      setStyleTags(profile.preferredStyleTags)
    }
  }, [profile])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaved(false)
    await savePreferences({ preferredColors: colors, preferredStyleTags: styleTags })
    setSaved(true)
  }

  if (isLoading && !profile) {
    return <Spinner label="Loading preferences" />
  }

  return (
    <form className="preferences-form" onSubmit={(e) => void handleSubmit(e)}>
      {error && (
        <p className="preferences-form__error" role="alert">
          {error}
        </p>
      )}
      {saved && !error && (
        <p className="preferences-form__success" role="status">
          Preferences saved.
        </p>
      )}
      <CheckboxGroup
        legend="Colores preferidos"
        name="colors"
        onChange={(next) => { setColors(next); setSaved(false) }}
        options={allColors}
        selected={colors}
      />
      <CheckboxGroup
        legend="Estilos preferidos"
        name="styleTags"
        onChange={(next) => { setStyleTags(next); setSaved(false) }}
        options={allStyleTags}
        selected={styleTags}
      />
      <Button disabled={isLoading} type="submit">
        {isLoading ? 'Guardando…' : 'Guardar preferencias'}
      </Button>
    </form>
  )
}
