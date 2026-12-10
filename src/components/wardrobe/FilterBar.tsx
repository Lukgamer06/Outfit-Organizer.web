import { useWardrobeStore } from '@/stores/wardrobeStore'
import type { ColorTag, StyleTag, WeatherWeight } from '@/types'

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
const styleLabels: Record<StyleTag, string> = {
  Casual: 'Casual',
  Formal: 'Formal',
  Sport: 'Deportivo',
  Streetwear: 'Streetwear',
  Business: 'Business',
  Party: 'Fiesta',
}
const weightLabels: Record<WeatherWeight, string> = {
  Light: 'Ligero',
  Medium: 'Medio',
  Heavy: 'Pesado',
}

interface FilterGroupProps<T extends string> {
  name: string
  legend: string
  options: readonly T[]
  selected: T[]
  onChange: (selected: T[]) => void
}

const FilterGroup = <T extends string>({
  name,
  legend,
  options,
  selected,
  onChange,
}: FilterGroupProps<T>) => (
  <fieldset className="wardrobe-filter-group">
    <legend>{legend}</legend>
    {options.map((option) => (
      <label className="wardrobe-filter-option" key={option}>
        <input
          checked={selected.includes(option)}
          name={name}
          onChange={(event) => {
            const nextSelected = event.currentTarget.checked
              ? [...selected, option]
              : selected.filter((value) => value !== option)
            onChange(nextSelected)
          }}
          type="checkbox"
          value={option}
        />
        {name === 'colors' ? (
          <span
            aria-label={option}
            className="wardrobe-filter-color"
            style={{ backgroundColor: colorHex[option as ColorTag] }}
          />
        ) : name === 'styleTags' ? (
          styleLabels[option as StyleTag]
        ) : name === 'weatherWeights' ? (
          weightLabels[option as WeatherWeight]
        ) : (
          option
        )}
      </label>
    ))}
  </fieldset>
)

export const FilterBar = () => {
  const filters = useWardrobeStore((state) => state.filters)
  const setFilters = useWardrobeStore((state) => state.setFilters)

  return (
    <div
      aria-label="Wardrobe filters"
      className="wardrobe-filter-bar"
      role="group"
    >
      <FilterGroup
        legend="Colores"
        name="colors"
        onChange={(selected) => setFilters({ colors: selected })}
        options={colors}
        selected={filters.colors}
      />
      <FilterGroup
        legend="Estilos"
        name="styleTags"
        onChange={(selected) => setFilters({ styleTags: selected })}
        options={styleTags}
        selected={filters.styleTags}
      />
      <FilterGroup
        legend="Peso de la prenda"
        name="weatherWeights"
        onChange={(selected) => setFilters({ weatherWeights: selected })}
        options={weatherWeights}
        selected={filters.weatherWeights}
      />
    </div>
  )
}
