import { useWardrobeStore } from '@/stores/wardrobeStore'
import type { ColorTag, ItemCategory, StyleTag, WeatherWeight } from '@/types'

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
        {option}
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
        legend="Category"
        name="categories"
        onChange={(selected) => setFilters({ categories: selected })}
        options={categories}
        selected={filters.categories}
      />
      <FilterGroup
        legend="Color"
        name="colors"
        onChange={(selected) => setFilters({ colors: selected })}
        options={colors}
        selected={filters.colors}
      />
      <FilterGroup
        legend="Style tag"
        name="styleTags"
        onChange={(selected) => setFilters({ styleTags: selected })}
        options={styleTags}
        selected={filters.styleTags}
      />
      <FilterGroup
        legend="Weather weight"
        name="weatherWeights"
        onChange={(selected) => setFilters({ weatherWeights: selected })}
        options={weatherWeights}
        selected={filters.weatherWeights}
      />
    </div>
  )
}
