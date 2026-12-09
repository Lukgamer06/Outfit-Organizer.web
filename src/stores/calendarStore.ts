import { create } from 'zustand'
import { db } from '@/db/dexie'
import { syncService } from '@/services/syncService'
import { useAuthStore } from '@/stores/authStore'
import type { Item, OutfitAssignment } from '@/types'

export type CalendarMode = 'monthly' | 'weekly'

interface CalendarState {
  mode: CalendarMode
  assignments: OutfitAssignment[]
  itemsByOutfit: ReadonlyMap<string, Item[]>
  viewDate: Date
  loadAssignments(): Promise<void>
  assignOutfit(date: string, outfitId: string): Promise<void>
  removeAssignment(date: string): Promise<void>
  setMode(mode: CalendarMode): void
  setViewDate(date: Date): void
}

const getAuthenticatedUserId = (): string => {
  const userId = useAuthStore.getState().session?.user.id
  if (!userId) {
    throw new Error('An authenticated session is required for calendar access.')
  }
  return userId
}

const getAssignmentsForUser = (userId: string): Promise<OutfitAssignment[]> =>
  db.assignments.where('userId').equals(userId).toArray()

const getCalendarDataForUser = async (
  userId: string,
): Promise<{
  assignments: OutfitAssignment[]
  itemsByOutfit: ReadonlyMap<string, Item[]>
}> => {
  const assignments = await getAssignmentsForUser(userId)
  const outfitIds = [...new Set(assignments.map(({ outfitId }) => outfitId))]
  if (outfitIds.length === 0) {
    return { assignments, itemsByOutfit: new Map() }
  }

  const outfitItems = await db.outfitItems
    .where('outfitId')
    .anyOf(outfitIds)
    .toArray()
  const itemIds = [...new Set(outfitItems.map(({ itemId }) => itemId))]
  const items = (await db.items.bulkGet(itemIds)).filter(
    (item): item is Item => item !== undefined && item.userId === userId,
  )
  const itemsById = new Map(items.map((item) => [item.id, item]))
  const itemsByOutfit = new Map<string, Item[]>()

  for (const { outfitId, itemId } of outfitItems) {
    const item = itemsById.get(itemId)
    if (!item) continue
    const outfitItemsList = itemsByOutfit.get(outfitId) ?? []
    outfitItemsList.push(item)
    itemsByOutfit.set(outfitId, outfitItemsList)
  }

  return { assignments, itemsByOutfit }
}

export const useCalendarStore = create<CalendarState>()((set) => ({
  mode: 'monthly',
  assignments: [],
  itemsByOutfit: new Map(),
  viewDate: new Date(),

  async loadAssignments() {
    const userId = getAuthenticatedUserId()
    const calendarData = await getCalendarDataForUser(userId)
    if (useAuthStore.getState().session?.user.id !== userId) {
      return
    }
    set(calendarData)
  },

  async assignOutfit(date, outfitId) {
    const userId = getAuthenticatedUserId()
    const assignment: OutfitAssignment = {
      id: crypto.randomUUID(),
      userId,
      date,
      outfitId,
      createdAt: new Date().toISOString(),
      syncStatus: 'pending',
    }

    const replacedAssignments = await db.transaction(
      'rw',
      db.outfits,
      db.assignments,
      async () => {
        const outfit = await db.outfits.get(outfitId)
        if (!outfit || outfit.userId !== userId) {
          throw new Error(`Cannot assign missing outfit: ${outfitId}`)
        }

        const existingAssignments = (
          await db.assignments.where('date').equals(date).toArray()
        ).filter((existing) => existing.userId === userId)
        for (const existing of existingAssignments) {
          await db.assignments.delete(existing.id)
        }
        await db.assignments.add(assignment)
        return existingAssignments
      },
    )

    set(await getCalendarDataForUser(userId))

    for (const replacedAssignment of replacedAssignments) {
      await syncService.deleteEntity('assignments', replacedAssignment.id)
    }
    await syncService.writeAssignment(assignment)

    set(await getCalendarDataForUser(userId))
  },

  async removeAssignment(date) {
    const userId = getAuthenticatedUserId()
    const removedAssignments = await db.transaction(
      'rw',
      db.assignments,
      async () => {
        const matchingAssignments = (
          await db.assignments.where('date').equals(date).toArray()
        ).filter((assignment) => assignment.userId === userId)
        for (const assignment of matchingAssignments) {
          await db.assignments.delete(assignment.id)
        }
        return matchingAssignments
      },
    )

    set(await getCalendarDataForUser(userId))

    for (const assignment of removedAssignments) {
      await syncService.deleteEntity('assignments', assignment.id)
    }

    set(await getCalendarDataForUser(userId))
  },

  setMode(mode) {
    set({ mode })
  },

  setViewDate(viewDate) {
    set({ viewDate })
  },
}))
