export type ItemCategory =
  | 'Top'
  | 'Bottom'
  | 'Dress'
  | 'Footwear'
  | 'Accessory'
  | 'Outerwear'

export type StyleTag =
  | 'Casual'
  | 'Formal'
  | 'Sport'
  | 'Streetwear'
  | 'Business'
  | 'Party'

export type WeatherWeight = 'Light' | 'Medium' | 'Heavy'

export type ColorTag =
  | 'Black'
  | 'White'
  | 'Gray'
  | 'Blue'
  | 'Red'
  | 'Green'
  | 'Brown'
  | 'Beige'
  | 'Pink'
  | 'Purple'
  | 'Yellow'
  | 'Orange'

export type SyncStatus = 'synced' | 'pending'

export interface PendingDelete {
  table: 'items' | 'outfits' | 'assignments'
  id: string
  imageLocalKey?: string
  deletedAt?: string
}

export type ItemImageSource =
  | { kind: 'file'; file: Blob }
  | { kind: 'url'; url: string }

export interface Item {
  id: string
  userId: string
  imageUrl: string
  imageLocalKey?: string
  category: ItemCategory
  primaryColor: ColorTag
  name?: string
  styleTags: StyleTag[]
  minTemp: number
  maxTemp: number
  rainSuitable: boolean
  weatherWeight: WeatherWeight
  createdAt: string
  updatedAt: string
  syncStatus: SyncStatus
}

// Validation rule: minTemp must be <= maxTemp for every Item.
export interface OutfitItem {
  outfitId: string
  itemId: string
}

export interface Outfit {
  id: string
  userId: string
  name: string
  isFavorite: boolean
  thumbnailDataUrl?: string
  createdAt: string
  updatedAt: string
  syncStatus: SyncStatus
}

export interface OutfitAssignment {
  id: string
  userId: string
  date: string
  outfitId: string
  createdAt: string
  syncStatus: SyncStatus
}

export interface PreferenceProfile {
  userId: string
  preferredColors: ColorTag[]
  preferredStyleTags: StyleTag[]
  updatedAt: string
  syncStatus: SyncStatus
}

export interface WeatherData {
  location: string
  minTemp: number
  maxTemp: number
  currentTemp: number
  isRaining: boolean
  fetchedAt: string
}

export interface AutotagResult {
  category?: ItemCategory
  primaryColor?: ColorTag
  styleTags?: StyleTag[]
  minTemp?: number
  maxTemp?: number
  rainSuitable?: boolean
  weatherWeight?: WeatherWeight
}

export interface OutfitScore {
  outfitId: string
  total: number
  breakdown: {
    favorite: number
    colorMatches: number
    styleTagMatches: number
    recentUsagePenalty: number
  }
}

export interface OutfitFeedback {
  id: string
  userId: string
  outfitId: string
  feedback: boolean
  createdAt: string
  syncStatus: SyncStatus
}
