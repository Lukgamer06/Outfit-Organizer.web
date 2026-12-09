import type { Item, OutfitAssignment } from '@/types'
import { CalendarCell } from './CalendarCell'
import { dateKey, isSameDate, weekStart } from './calendarDate'

export interface CalendarWeekProps {
  viewDate: Date
  assignments: OutfitAssignment[]
  onSelect: (date: Date) => void
  itemsByOutfit?: ReadonlyMap<string, Item[]>
}

export const CalendarWeek = ({
  viewDate,
  assignments,
  onSelect,
  itemsByOutfit,
}: CalendarWeekProps) => {
  const firstDate = weekStart(viewDate)
  const today = new Date()
  const assignmentByDate = new Map(
    assignments.map((assignment) => [assignment.date, assignment]),
  )
  const dates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(firstDate)
    date.setDate(firstDate.getDate() + index)
    return date
  })

  return (
    <section
      aria-label={`Week of ${firstDate.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })}`}
      className="calendar-week"
    >
      <div aria-label="Calendar week grid" className="calendar-grid" role="grid">
        <div className="calendar-grid__weekdays" role="row">
          {dates.map((date) => (
            <span key={dateKey(date)} role="columnheader">
              {date.toLocaleDateString('en-US', { weekday: 'short' })}
            </span>
          ))}
        </div>
        <div className="calendar-grid__week" role="row">
          {dates.map((date) => {
            const assignment = assignmentByDate.get(dateKey(date))
            return (
              <CalendarCell
                assignedItems={
                  assignment
                    ? (itemsByOutfit?.get(assignment.outfitId) ?? [])
                    : undefined
                }
                date={date}
                isToday={isSameDate(date, today)}
                key={dateKey(date)}
                onSelect={onSelect}
                outfitAssignment={assignment}
              />
            )
          })}
        </div>
      </div>
    </section>
  )
}
