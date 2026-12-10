import { create } from 'zustand'
import { db } from '@/db/dexie'
import { syncService } from '@/services/syncService'
import {
  captureAccountScope,
  isAccountScopeActive,
} from '@/stores/accountScope'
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

  const ownedOutfits = await db.outfits.bulkGet(outfitIds)
  const ownedOutfitIds = new Set(
    ownedOutfits
      .filter(
        (outfit): outfit is NonNullable<typeof outfit> =>
          outfit !== undefined && outfit.userId === userId,
      )
      .map((outfit) => outfit.id),
  )
  if (ownedOutfitIds.size === 0) {
    return { assignments, itemsByOutfit: new Map() }
  }

  const outfitItems = await db.outfitItems
    .where('outfitId')
    .anyOf([...ownedOutfitIds])
    .toArray()
  const itemIds = [...new Set(outfitItems.map(({ itemId }) => itemId))]
  const items =
    itemIds.length === 0
      ? []
      : await db.items
          .where('id')
          .anyOf(itemIds)
          .filter((item) => item.userId === userId)
          .toArray()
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
    const scope = captureAccountScope()
    const userId = scope.userId
    const calendarData = await getCalendarDataForUser(userId)
    if (!isAccountScopeActive(scope)) {
      return
    }
    set(calendarData)
  },

  async assignOutfit(date, outfitId) {
    const scope = captureAccountScope()
    const userId = scope.userId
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
      db.pendingDeletes,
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
          await db.pendingDeletes.put({
            table: 'assignments',
            id: existing.id,
            deletedAt: new Date().toISOString(),
          })
        }
        await db.assignments.add(assignment)
        return existingAssignments
      },
    )

    if (isAccountScopeActive(scope)) {
      set(await getCalendarDataForUser(userId))
    }

    for (const replacedAssignment of replacedAssignments) {
      await syncService.deleteEntity('assignments', replacedAssignment.id)
    }
    await syncService.writeAssignment(assignment)

    if (isAccountScopeActive(scope)) {
      set(await getCalendarDataForUser(userId))
    }
  },

  async removeAssignment(date) {
    const scope = captureAccountScope()
    const userId = scope.userId
    const removedAssignments = await db.transaction(
      'rw',
      db.assignments,
      db.pendingDeletes,
      async () => {
        const matchingAssignments = (
          await db.assignments.where('date').equals(date).toArray()
        ).filter((assignment) => assignment.userId === userId)
        for (const assignment of matchingAssignments) {
          await db.assignments.delete(assignment.id)
          await db.pendingDeletes.put({
            table: 'assignments',
            id: assignment.id,
            deletedAt: new Date().toISOString(),
          })
        }
        return matchingAssignments
      },
    )

    if (isAccountScopeActive(scope)) {
      set(await getCalendarDataForUser(userId))
    }

    for (const assignment of removedAssignments) {
      await syncService.deleteEntity('assignments', assignment.id)
    }

    if (isAccountScopeActive(scope)) {
      set(await getCalendarDataForUser(userId))
    }
  },

  setMode(mode) {
    set({ mode })
  },

  setViewDate(viewDate) {
    set({ viewDate })
  },
}))
