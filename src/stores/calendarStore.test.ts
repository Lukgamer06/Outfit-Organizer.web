import 'fake-indexeddb/auto'

import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/dexie'
import { syncService } from '@/services/syncService'
import type { Item, Outfit, OutfitAssignment } from '@/types'
import { useCalendarStore } from './calendarStore'

vi.mock('@/stores/authStore', () => ({
  useAuthStore: {
    getState: () => ({
      session: { user: { id: 'user-under-test' } },
    }),
  },
}))

vi.mock('@/services/syncService', async () => {
  const { db: localDb } = await import('@/db/dexie')
  return {
    syncService: {
      writeAssignment: vi.fn(async (assignment: OutfitAssignment) => {
        await localDb.assignments.put({
          ...assignment,
          syncStatus: 'pending',
        })
      }),
      deleteEntity: vi.fn(),
    },
  }
})

const createOutfit = (id: string, userId = 'user-under-test'): Outfit => ({
  id,
  userId,
  name: `Outfit ${id}`,
  isFavorite: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
})

const createAssignment = (
  id: string,
  date: string,
  outfitId: string,
  userId = 'user-under-test',
): OutfitAssignment => ({
  id,
  userId,
  date,
  outfitId,
  createdAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
})

const calendarAssignmentScenarioArbitrary = fc.record({
  dayOffset: fc.integer({ min: -3_650, max: 3_650 }),
  outfitId: fc.uuid(),
})

const calendarRemovalScenarioArbitrary = fc.record({
  dayOffset: fc.integer({ min: -3_650, max: 3_650 }),
  assignmentId: fc.uuid(),
  outfitId: fc.uuid(),
})

describe('calendarStore', () => {
  afterEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.outfits.clear(),
      db.outfitItems.clear(),
      db.assignments.clear(),
    ])
    useCalendarStore.setState({
      mode: 'monthly',
      assignments: [],
      itemsByOutfit: new Map(),
      viewDate: new Date('2026-01-01T00:00:00.000Z'),
    })
    vi.mocked(syncService.writeAssignment).mockClear()
    vi.mocked(syncService.deleteEntity).mockClear()
  })

  it('loads assignments belonging to the authenticated user', async () => {
    await db.assignments.bulkPut([
      createAssignment('owned', '2026-01-01', 'outfit-1'),
      createAssignment('other-user', '2026-01-02', 'outfit-2', 'other-user'),
    ])

    await useCalendarStore.getState().loadAssignments()

    expect(useCalendarStore.getState().assignments).toEqual([
      await db.assignments.get('owned'),
    ])
  })

  it('hydrates assigned outfit items for calendar board thumbnails', async () => {
    const assignedOutfit = createOutfit('outfit-with-items')
    const item: Item = {
      id: 'assigned-item',
      userId: 'user-under-test',
      imageUrl: 'https://example.com/item.png',
      category: 'Top',
      primaryColor: 'Blue',
      styleTags: ['Casual'],
      minTemp: 0,
      maxTemp: 20,
      rainSuitable: true,
      weatherWeight: 'Medium',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      syncStatus: 'synced',
    }
    await Promise.all([
      db.outfits.put(assignedOutfit),
      db.assignments.put(
        createAssignment(
          'assignment-with-items',
          '2026-01-03',
          assignedOutfit.id,
        ),
      ),
      db.items.put(item),
      db.outfitItems.put({
        outfitId: assignedOutfit.id,
        itemId: item.id,
      }),
    ])

    await useCalendarStore.getState().loadAssignments()

    expect(
      useCalendarStore.getState().itemsByOutfit.get(assignedOutfit.id),
    ).toEqual([item])
  })

  it('replaces an assignment for the selected date and syncs the replacement', async () => {
    const oldAssignment = createAssignment(
      'old-assignment',
      '2026-01-02',
      'old-outfit',
    )
    await db.outfits.bulkPut([
      createOutfit('old-outfit'),
      createOutfit('new-outfit'),
    ])
    await db.assignments.put(oldAssignment)
    await useCalendarStore.getState().loadAssignments()

    await useCalendarStore.getState().assignOutfit('2026-01-02', 'new-outfit')

    const assignments = await db.assignments
      .where('date')
      .equals('2026-01-02')
      .toArray()
    expect(assignments).toHaveLength(1)
    expect(assignments[0].outfitId).toBe('new-outfit')
    expect(assignments[0].id).not.toBe(oldAssignment.id)
    expect(syncService.deleteEntity).toHaveBeenCalledWith(
      'assignments',
      oldAssignment.id,
    )
    expect(syncService.writeAssignment).toHaveBeenCalledWith(assignments[0])
    expect(
      vi.mocked(syncService.deleteEntity).mock.invocationCallOrder[0],
    ).toBeLessThan(
      vi.mocked(syncService.writeAssignment).mock.invocationCallOrder[0],
    )
  })

  it('Property 24: Calendar Assignment Round-Trip — Validates: Requirements 6.2, 6.3', async () => {
    await fc.assert(
      fc.asyncProperty(
        calendarAssignmentScenarioArbitrary,
        async ({ dayOffset, outfitId }) => {
          await Promise.all([db.outfits.clear(), db.assignments.clear()])
          useCalendarStore.setState({
            mode: 'monthly',
            assignments: [],
            viewDate: new Date('2026-01-01T00:00:00.000Z'),
          })
          vi.mocked(syncService.writeAssignment).mockClear()

          const date = new Date(Date.UTC(2026, 0, 1 + dayOffset))
            .toISOString()
            .slice(0, 10)
          await db.outfits.put(createOutfit(outfitId))

          await useCalendarStore.getState().assignOutfit(date, outfitId)

          const persistedAssignments = await db.assignments
            .where('date')
            .equals(date)
            .toArray()
          expect(persistedAssignments).toHaveLength(1)
          expect(persistedAssignments[0].outfitId).toBe(outfitId)
          expect(syncService.writeAssignment).toHaveBeenCalledWith(
            persistedAssignments[0],
          )

          await useCalendarStore.getState().loadAssignments()
          const loadedAssignment = useCalendarStore
            .getState()
            .assignments.find((assignment) => assignment.date === date)
          expect(loadedAssignment?.outfitId).toBe(outfitId)
        },
      ),
      { numRuns: 100 },
    )
  })

  it('hard-deletes assignments for a date without deleting another user’s record', async () => {
    await db.assignments.bulkPut([
      createAssignment('current-user', '2026-01-03', 'outfit-1'),
      createAssignment('other-user', '2026-01-03', 'outfit-2', 'other-user'),
    ])
    await useCalendarStore.getState().loadAssignments()

    await useCalendarStore.getState().removeAssignment('2026-01-03')

    expect(await db.assignments.get('current-user')).toBeUndefined()
    expect(await db.assignments.get('other-user')).toBeDefined()
    expect(syncService.deleteEntity).toHaveBeenCalledWith(
      'assignments',
      'current-user',
    )
    expect(useCalendarStore.getState().assignments).toEqual([])
  })

  it('Property 25: Calendar Assignment Removal Leaves No Record — Validates: Requirements 6.4', async () => {
    await fc.assert(
      fc.asyncProperty(
        calendarRemovalScenarioArbitrary,
        async ({ dayOffset, assignmentId, outfitId }) => {
          await Promise.all([db.outfits.clear(), db.assignments.clear()])
          useCalendarStore.setState({
            mode: 'monthly',
            assignments: [],
            viewDate: new Date('2026-01-01T00:00:00.000Z'),
          })
          vi.mocked(syncService.deleteEntity).mockClear()

          const date = new Date(Date.UTC(2026, 0, 1 + dayOffset))
            .toISOString()
            .slice(0, 10)
          await db.outfits.put(createOutfit(outfitId))
          await db.assignments.put(
            createAssignment(assignmentId, date, outfitId),
          )
          await useCalendarStore.getState().loadAssignments()

          await useCalendarStore.getState().removeAssignment(date)

          expect(await db.assignments.get(assignmentId)).toBeUndefined()
          expect(await db.assignments.where('date').equals(date).count()).toBe(
            0,
          )
          expect(
            useCalendarStore
              .getState()
              .assignments.some((assignment) => assignment.date === date),
          ).toBe(false)
          expect(syncService.deleteEntity).toHaveBeenCalledWith(
            'assignments',
            assignmentId,
          )
        },
      ),
      { numRuns: 100 },
    )
  })

  it('updates calendar mode and view date', () => {
    const viewDate = new Date('2026-06-15T00:00:00.000Z')

    useCalendarStore.getState().setMode('weekly')
    useCalendarStore.getState().setViewDate(viewDate)

    expect(useCalendarStore.getState().mode).toBe('weekly')
    expect(useCalendarStore.getState().viewDate).toBe(viewDate)
  })

  it('rejects assignments to outfits outside the user wardrobe', async () => {
    await db.outfits.put(createOutfit('other-user-outfit', 'other-user'))

    await expect(
      useCalendarStore
        .getState()
        .assignOutfit('2026-01-04', 'other-user-outfit'),
    ).rejects.toThrow('Cannot assign missing outfit: other-user-outfit')

    expect(await db.assignments.count()).toBe(0)
    expect(syncService.writeAssignment).not.toHaveBeenCalled()
  })
})
