import { BoardThumbnail } from '@/components/board/BoardThumbnail'
import type { Item, OutfitAssignment } from '@/types'
import { dateKey } from './calendarDate'

export interface CalendarCellProps {
  date: Date
  outfitAssignment?: OutfitAssignment
  isToday: boolean
  onSelect: (date: Date) => void
  assignedItems?: Item[]
}

export const CalendarCell = ({
  date,
  outfitAssignment,
  isToday,
  onSelect,
  assignedItems = [],
}: CalendarCellProps) => {
  const key = dateKey(date)
  const dateLabel = date.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  return (
    <div
      aria-current={isToday ? 'date' : undefined}
      className={[
        'calendar-cell',
        isToday && 'calendar-cell--today',
        outfitAssignment && 'calendar-cell--assigned',
      ]
        .filter(Boolean)
        .join(' ')}
      role="gridcell"
    >
      <button
        aria-label={dateLabel}
        className="calendar-cell__select"
        onClick={() => onSelect(date)}
        type="button"
      >
        <time className="calendar-cell__date" dateTime={key}>
          {date.getDate()}
        </time>
        {outfitAssignment && (
          <BoardThumbnail items={assignedItems} />
        )}
      </button>
    </div>
  )
}
