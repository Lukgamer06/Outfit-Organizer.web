import { useWardrobeStore } from '@/stores/wardrobeStore'
import type { WardrobeSortKey } from '@/stores/wardrobeStore'

const sortOptions: Array<{ value: WardrobeSortKey; label: string }> = [
  { value: 'createdAt', label: 'Creation date' },
  { value: 'updatedAt', label: 'Last modification date' },
  { value: 'category', label: 'Category' },
]

const parseSortKey = (value: string): WardrobeSortKey => {
  const option = sortOptions.find((sortOption) => sortOption.value === value)
  if (!option) throw new Error(`Unsupported wardrobe sort key: ${value}`)
  return option.value
}

export const SortBar = () => {
  const sortKey = useWardrobeStore((state) => state.sortKey)
  const setSortKey = useWardrobeStore((state) => state.setSortKey)

  return (
    <label className="wardrobe-sort-bar">
      Sort by
      <select
        onChange={(event) =>
          setSortKey(parseSortKey(event.currentTarget.value))
        }
        value={sortKey}
      >
        {sortOptions.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
}
