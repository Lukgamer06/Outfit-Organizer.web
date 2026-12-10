import type { Item, OutfitAssignment } from '@/types'
import { CalendarCell } from './CalendarCell'
import { dateKey, isSameDate } from './calendarDate'

export interface CalendarMonthProps {
  viewDate: Date
  assignments: OutfitAssignment[]
  onSelect: (date: Date) => void
  itemsByOutfit?: ReadonlyMap<string, Item[]>
}

const weekdays = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

export const CalendarMonth = ({
  viewDate,
  assignments,
  onSelect,
  itemsByOutfit,
}: CalendarMonthProps) => {
  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()
  const firstDay = new Date(year, month, 1)
  const mondayOffset = (firstDay.getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const rowCount = Math.ceil((mondayOffset + daysInMonth) / 7)
  const today = new Date()
  const assignmentByDate = new Map(
    assignments.map((assignment) => [assignment.date, assignment]),
  )

  return (
    <section
      aria-label={viewDate.toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
      })}
      className="calendar-month"
    >
      <div
        aria-label="Calendar month grid"
        className="calendar-grid"
        role="grid"
      >
        <div className="calendar-grid__weekdays" role="row">
          {weekdays.map((weekday) => (
            <span key={weekday} role="columnheader">
              {weekday}
            </span>
          ))}
        </div>
        {Array.from({ length: rowCount }, (_, row) => (
          <div className="calendar-grid__week" key={row} role="row">
            {Array.from({ length: 7 }, (_, column) => {
              const day = row * 7 + column - mondayOffset + 1
              if (day < 1 || day > daysInMonth) {
                return (
                  <div
                    aria-hidden="true"
                    className="calendar-grid__empty"
                    key={column}
                    role="gridcell"
                  />
                )
              }

              const date = new Date(year, month, day)
              const key = dateKey(date)
              const assignment = assignmentByDate.get(key)
              return (
                <CalendarCell
                  assignedItems={
                    assignment
                      ? (itemsByOutfit?.get(assignment.outfitId) ?? [])
                      : undefined
                  }
                  date={date}
                  isToday={isSameDate(date, today)}
                  key={key}
                  onSelect={onSelect}
                  outfitAssignment={assignment}
                />
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}
