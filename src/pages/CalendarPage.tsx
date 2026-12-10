import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, Modal, Spinner } from '@/components/common'
import { CalendarMonth, CalendarWeek } from '@/components/calendar'
import { dateKey } from '@/components/calendar/calendarDate'
import { useCalendarStore } from '@/stores/calendarStore'
import { useOutfitStore } from '@/stores/outfitStore'
import type { CalendarMode } from '@/stores/calendarStore'
import { BoardThumbnail } from '@/components/board/BoardThumbnail'
import './CalendarPage.css'

const errorMessage = (reason: unknown): string =>
  reason instanceof Error ? reason.message : 'Unable to load the calendar.'

export const CalendarPage = () => {
  const mode = useCalendarStore((state) => state.mode)
  const assignments = useCalendarStore((state) => state.assignments)
  const itemsByOutfit = useCalendarStore((state) => state.itemsByOutfit)
  const viewDate = useCalendarStore((state) => state.viewDate)
  const loadAssignments = useCalendarStore((state) => state.loadAssignments)
  const assignOutfit = useCalendarStore((state) => state.assignOutfit)
  const removeAssignment = useCalendarStore((state) => state.removeAssignment)
  const setMode = useCalendarStore((state) => state.setMode)
  const setViewDate = useCalendarStore((state) => state.setViewDate)
  const outfits = useOutfitStore((state) => state.outfits)
  const loadOutfits = useOutfitStore((state) => state.loadOutfits)
  const [isLoading, setIsLoading] = useState(true)
  const [pageError, setPageError] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [selectedOutfitId, setSelectedOutfitId] = useState('')
  const [isPickerOpen, setPickerOpen] = useState(false)
  const [pickerError, setPickerError] = useState<string | null>(null)
  const selectedDateKey = selectedDate ? dateKey(selectedDate) : null
  const selectedAssignment = selectedDateKey
    ? assignments.find(({ date }) => date === selectedDateKey)
    : undefined
  const todayKey = dateKey(new Date())
  const todayAssignment =
    assignments.find(({ date }) => date === todayKey) ?? selectedAssignment
  const visibleAssignment = selectedAssignment ?? todayAssignment
  const visibleOutfit =
    visibleAssignment
      ? outfits.find((outfit) => outfit.id === visibleAssignment.outfitId)
      : undefined

  useEffect(() => {
    let isMounted = true
    void Promise.all([loadAssignments(), loadOutfits()])
      .catch((reason: unknown) => {
        if (isMounted) setPageError(errorMessage(reason))
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [loadAssignments, loadOutfits])

  const openDatePicker = (date: Date) => {
    const assignment = assignments.find(
      ({ date: assignedDate }) => assignedDate === dateKey(date),
    )
    setSelectedDate(date)
    setSelectedOutfitId(assignment?.outfitId ?? '')
    setPickerError(null)
    setPickerOpen(true)
  }

  const closeDatePicker = () => {
    setPickerOpen(false)
    setSelectedDate(null)
    setSelectedOutfitId('')
    setPickerError(null)
  }

  const handleModeChange = (nextMode: CalendarMode) => {
    setMode(nextMode)
  }

  const shiftViewDate = (direction: -1 | 1) => {
    const nextDate = new Date(viewDate)
    if (mode === 'monthly') {
      nextDate.setDate(1)
      nextDate.setMonth(nextDate.getMonth() + direction)
    } else {
      nextDate.setDate(nextDate.getDate() + direction * 7)
    }
    setViewDate(nextDate)
  }

  const handleAssign = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedDate || !selectedOutfitId) {
      setPickerError('Select an outfit to assign to this date.')
      return
    }

    setPickerError(null)
    try {
      await assignOutfit(dateKey(selectedDate), selectedOutfitId)
      closeDatePicker()
    } catch (reason: unknown) {
      setPickerError(errorMessage(reason))
    }
  }

  const handleRemoveAssignment = async () => {
    if (!selectedDate) return

    setPickerError(null)
    try {
      await removeAssignment(dateKey(selectedDate))
      closeDatePicker()
    } catch (reason: unknown) {
      setPickerError(errorMessage(reason))
    }
  }

  const periodLabel =
    mode === 'monthly'
      ? viewDate.toLocaleDateString('es-ES', {
          month: 'long',
          year: 'numeric',
        })
      : `Semana del ${new Date(
          viewDate.getFullYear(),
          viewDate.getMonth(),
          viewDate.getDate() - viewDate.getDay(),
        ).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })}`

  return (
    <main className="calendar-page">
      <header className="calendar-page__header">
        <h1>Calendario</h1>
      </header>
      {pageError && (
        <p className="calendar-page__error" role="alert">
          {pageError}
        </p>
      )}
      <nav aria-label="Calendar controls" className="calendar-page__toolbar">
        <div aria-label="Calendar view" className="calendar-page__modes">
          <Button
            aria-pressed={mode === 'monthly'}
            onClick={() => handleModeChange('monthly')}
          >
            Mes
          </Button>
          <Button
            aria-pressed={mode === 'weekly'}
            onClick={() => handleModeChange('weekly')}
          >
            Semana
          </Button>
        </div>
        <div className="calendar-page__navigation">
          <Button aria-label="Anterior" onClick={() => shiftViewDate(-1)}>
            Anterior
          </Button>
          <Button onClick={() => setViewDate(new Date())}>Hoy</Button>
          <Button aria-label="Siguiente" onClick={() => shiftViewDate(1)}>
            Siguiente
          </Button>
        </div>
        <h2 aria-live="polite" className="calendar-page__period">
          {periodLabel}
        </h2>
      </nav>
      {isLoading ? (
        <Spinner label="Loading calendar" />
      ) : (
        <>
          {mode === 'monthly' ? (
            <CalendarMonth
              assignments={assignments}
              itemsByOutfit={itemsByOutfit}
              onSelect={openDatePicker}
              viewDate={viewDate}
            />
          ) : (
            <CalendarWeek
              assignments={assignments}
              itemsByOutfit={itemsByOutfit}
              onSelect={openDatePicker}
              viewDate={viewDate}
            />
          )}
        </>
      )}
      {visibleOutfit && (
        <section className="calendar-page__selected">
          <p>
            {(selectedDate ?? new Date()).toLocaleDateString('es-ES', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
            {(selectedDate ? dateKey(selectedDate) === todayKey : true) ? ' · Hoy' : ''}
          </p>
          <strong>{visibleOutfit.name}</strong>
          <div className="calendar-page__selected-board">
            <BoardThumbnail
              items={itemsByOutfit?.get(visibleOutfit.id) ?? []}
            />
          </div>
          <div className="calendar-page__selected-actions">
            <Button
              onClick={() => {
                const date = selectedDate ?? new Date()
                setSelectedDate(date)
                setSelectedOutfitId(visibleOutfit.id)
                setPickerOpen(true)
              }}
            >
              Reemplazar
            </Button>
            <Button
              onClick={() => {
                const date = selectedDate ?? new Date()
                setSelectedDate(date)
                void removeAssignment(dateKey(date))
              }}
            >
              Quitar
            </Button>
          </div>
        </section>
      )}
      <Modal
        isOpen={isPickerOpen}
        onClose={closeDatePicker}
        title={
          selectedDate
            ? `Outfit for ${selectedDate.toLocaleDateString('en-US', {
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })}`
            : 'Select an outfit'
        }
      >
        <form
          className="calendar-picker"
          onSubmit={(event) => void handleAssign(event)}
        >
          <label htmlFor="calendar-outfit-picker">Outfit</label>
          <select
            id="calendar-outfit-picker"
            onChange={(event) => {
              setSelectedOutfitId(event.currentTarget.value)
              setPickerError(null)
            }}
            value={selectedOutfitId}
          >
            <option value="">Select an outfit</option>
            {outfits.map((outfit) => (
              <option key={outfit.id} value={outfit.id}>
                {outfit.name}
              </option>
            ))}
          </select>
          {outfits.length === 0 && (
            <p>No saved outfits are available to assign.</p>
          )}
          {pickerError && <p role="alert">{pickerError}</p>}
          <div className="calendar-picker__actions">
            <Button disabled={!selectedOutfitId} type="submit">
              {selectedAssignment ? 'Replace outfit' : 'Assign outfit'}
            </Button>
            {selectedAssignment && (
              <Button
                onClick={() => void handleRemoveAssignment()}
                type="button"
              >
                Remove assignment
              </Button>
            )}
          </div>
        </form>
      </Modal>
    </main>
  )
}
