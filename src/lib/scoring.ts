import type { Item, Outfit, OutfitScore, PreferenceProfile } from '@/types'

export function scoreOutfit(
  outfit: Outfit,
  outfitItemsMap: Map<string, string[]>,
  items: Item[],
  preferences: PreferenceProfile,
  yesterdayItemIds: Set<string>,
): OutfitScore {
  const itemIds = outfitItemsMap.get(outfit.id) ?? []
  const outfitItems = items.filter((item) => itemIds.includes(item.id))

  const favorite = outfit.isFavorite ? 20 : 0
  const colorMatches =
    outfitItems.filter((item) =>
      preferences.preferredColors.includes(item.primaryColor),
    ).length * 10
  const styleTagMatches =
    outfitItems
      .flatMap((item) => item.styleTags)
      .filter((tag) => preferences.preferredStyleTags.includes(tag)).length * 15
  const recentUsagePenalty = outfitItems.some((item) =>
    yesterdayItemIds.has(item.id),
  )
    ? -5
    : 0

  return {
    outfitId: outfit.id,
    total: favorite + colorMatches + styleTagMatches + recentUsagePenalty,
    breakdown: {
      favorite,
      colorMatches,
      styleTagMatches,
      recentUsagePenalty,
    },
  }
}

export function rankOutfits(
  outfits: Outfit[],
  outfitItemsMap: Map<string, string[]>,
  items: Item[],
  preferences: PreferenceProfile,
  yesterdayItemIds: Set<string>,
): Outfit[] {
  return [...outfits]
    .map((outfit) => ({
      outfit,
      score: scoreOutfit(
        outfit,
        outfitItemsMap,
        items,
        preferences,
        yesterdayItemIds,
      ),
    }))
    .sort((left, right) => {
      if (right.score.total !== left.score.total) {
        return right.score.total - left.score.total
      }

      return (
        new Date(right.outfit.createdAt).getTime() -
        new Date(left.outfit.createdAt).getTime()
      )
    })
    .map(({ outfit }) => outfit)
}
